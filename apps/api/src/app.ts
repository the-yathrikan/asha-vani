import { createHash } from 'node:crypto';
import Fastify, { type FastifyError, type FastifyInstance } from 'fastify';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import swagger from '@fastify/swagger';
import { jsonSchemaTransform, serializerCompiler, validatorCompiler, type ZodTypeProvider } from 'fastify-type-provider-zod';
import { IDEMPOTENCY_HEADER, UuidSchema } from '@asha/shared';
import type { AuthInfo } from './auth';
import type { Deps } from './deps';
import { AppError } from './errors';
import { formRoutes } from './routes/forms';
import { miscRoutes } from './routes/misc';
import { devRoutes } from './routes/dev';

declare module 'fastify' {
  interface FastifyRequest {
    auth?: AuthInfo;
    idempotencyKey?: string;
  }
  interface FastifyContextConfig {
    /** No auth (healthz, openapi, webhooks with their own token, dev login). */
    public?: boolean;
    /** Skip Idempotency-Key handling (webhooks). */
    noIdempotency?: boolean;
  }
}

export type App = FastifyInstance & { withTypeProvider(): FastifyInstance };

function matchesCorsPattern(pattern: string, origin: string): boolean {
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*');
  return new RegExp(`^${escaped}$`).test(origin);
}

export async function buildApp(deps: Deps) {
  const app = Fastify({
    trustProxy: true,
    bodyLimit: 256 * 1024,
    logger: {
      level: deps.config.NODE_ENV === 'test' ? 'silent' : deps.config.LOG_LEVEL,
      // Never log bodies, query strings (names!) or tokens: route pattern, status and timing only.
      redact: ['req.headers.authorization', 'req.headers.cookie', 'headers.authorization'],
      serializers: {
        req: (req) => ({ method: req.method, route: req.routeOptions?.url ?? 'unknown', reqId: req.id }),
        res: (res) => ({ statusCode: res.statusCode }),
      },
    },
    genReqId: () => crypto.randomUUID(),
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  // Raw audio bodies for /stt.
  app.addContentTypeParser(/^audio\//, { parseAs: 'buffer', bodyLimit: 5_000_000 }, (_req, body, done) => done(null, body));

  const allowedOrigins = deps.config.CORS_ORIGINS.split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);

  await app.register(cors, {
    origin: (origin, cb) => {
      if (!origin) return cb(null, true);
      const clean = origin.replace(/\/+$/, '');
      const ok = allowedOrigins.some((allowed) =>
        allowed === '*' || allowed === clean || (allowed.includes('*') && matchesCorsPattern(allowed, clean)),
      );
      cb(null, ok);
    },
    allowedHeaders: ['authorization', 'content-type', IDEMPOTENCY_HEADER],
    exposedHeaders: ['idempotent-replay'],
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
  });

  await app.register(swagger, {
    openapi: {
      info: { title: 'ASHA Vaani API', version: deps.config.APP_VERSION },
      components: { securitySchemes: { bearer: { type: 'http', scheme: 'bearer', bearerFormat: 'JWT' } } },
      security: [{ bearer: [] }],
    },
    transform: jsonSchemaTransform,
  });

  // --- Auth on every route: verified before the body is even parsed. ---
  app.addHook('onRequest', async (req) => {
    if (req.method === 'OPTIONS' || req.routeOptions.config?.public) return;
    const header = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new AppError(401, 'UNAUTHENTICATED', 'Missing bearer token');
    req.auth = await deps.verifier(header.slice(7));
  });

  await app.register(rateLimit, {
    max: deps.config.RATE_LIMIT_PER_MIN,
    timeWindow: '1 minute',
    keyGenerator: (req) => req.auth?.userId ?? req.ip,
    allowList: (req) => Boolean(req.routeOptions.config?.public),
    errorResponseBuilder: (_req, ctx) => ({ statusCode: 429, code: 'RATE_LIMITED', message: `Too many requests, retry in ${ctx.after}` }),
  });

  // --- Idempotency: every POST carries a client UUID; retries replay the stored response. ---
  app.addHook('preHandler', async (req, reply) => {
    if (req.method !== 'POST' || req.routeOptions.config?.public || req.routeOptions.config?.noIdempotency) return;
    const key = req.headers[IDEMPOTENCY_HEADER];
    if (typeof key !== 'string' || !UuidSchema.safeParse(key).success) {
      throw new AppError(400, 'IDEMPOTENCY_KEY_REQUIRED', 'Idempotency-Key header (UUID) is required', IDEMPOTENCY_HEADER);
    }
    const hash = createHash('sha256');
    hash.update(Buffer.isBuffer(req.body) ? req.body : JSON.stringify(req.body ?? null));
    const route = `${req.method} ${req.routeOptions.url}`;
    const r = await deps.repo.reserveIdempotency(req.auth!.userId, key, route, hash.digest('hex'));
    if (r.state === 'mismatch') throw new AppError(409, 'IDEMPOTENCY_MISMATCH', 'This Idempotency-Key was used for a different request');
    if (r.state === 'in_progress') throw new AppError(409, 'IN_PROGRESS', 'The first request with this key is still running; retry shortly');
    if (r.state === 'replay') {
      return reply.code(r.statusCode).header('idempotent-replay', 'true').type('application/json').send(JSON.stringify(r.body));
    }
    req.idempotencyKey = key;
  });

  app.addHook('onSend', async (req, reply, payload) => {
    if (!req.idempotencyKey || reply.getHeader('idempotent-replay')) return payload;
    const { userId } = req.auth!;
    if (reply.statusCode >= 500) await deps.repo.releaseIdempotency(userId, req.idempotencyKey);
    else await deps.repo.completeIdempotency(userId, req.idempotencyKey, reply.statusCode, typeof payload === 'string' ? JSON.parse(payload) : null);
    return payload;
  });

  // --- One error shape: { code, message, field? } ---
  app.setErrorHandler((err: FastifyError & { field?: string }, req, reply) => {
    if (err instanceof AppError) return reply.code(err.statusCode).send(err.toJSON());
    if (err.validation) {
      const first = err.validation[0];
      const path = first?.instancePath?.replace(/^\//, '').replace(/\//g, '.') ?? '';
      const field = [err.validationContext === 'body' ? '' : err.validationContext, path].filter(Boolean).join('.') || undefined;
      return reply.code(400).send({ code: 'VALIDATION', message: first?.message ?? 'Invalid request', ...(field ? { field } : {}) });
    }
    const status = err.statusCode && err.statusCode >= 400 ? err.statusCode : 500;
    if (status >= 500) req.log.error({ errName: err.name, errCode: err.code, errMessage: err.message }, 'request_failed');
    const code = status === 429 ? 'RATE_LIMITED' : status >= 500 ? 'INTERNAL' : (err.code ?? 'BAD_REQUEST');
    return reply.code(status).send({ code, message: status >= 500 ? 'Something went wrong' : err.message });
  });
  app.setNotFoundHandler((_req, reply) => reply.code(404).send({ code: 'NOT_FOUND', message: 'Route not found' }));

  await app.register(formRoutes(deps));
  await app.register(miscRoutes(deps));
  if (deps.devIssuer) await app.register(devRoutes(deps));

  app.get('/openapi.json', { config: { public: true }, schema: { hide: true } }, async () => app.swagger());
  return app;
}
