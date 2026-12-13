import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  AudioUploadRequestSchema, AudioUploadResponseSchema, BeneficiarySchema, CreateBeneficiaryRequestSchema, dayOfLife, DueTodayResponseSchema, HealthResponseSchema, indiaToday,
  MatchQuerySchema, MatchResponseSchema, MeResponseSchema, NewbornsResponseSchema, SttQuerySchema, SttResponseSchema, TtsRequestSchema, TtsResponseSchema,
} from '@asha/shared';
import type { Deps } from '../deps';
import { AppError, notFound } from '../errors';
import { dueToday } from '../services/due';
import { errors, requireAsha } from './common';

const EXT: Record<string, string> = { 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mp4': 'm4a', 'audio/wav': 'wav' };

export const miscRoutes = (deps: Deps): FastifyPluginAsync => async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const now = () => deps.now?.() ?? new Date();

  app.get('/health', { config: { public: true }, schema: { tags: ['ops'], response: { 200: HealthResponseSchema } } }, async () => ({
    ok: true as const,
    version: deps.config.APP_VERSION,
  }));

  app.get('/healthz', { config: { public: true }, schema: { tags: ['ops'], response: { 200: HealthResponseSchema } } }, async () => ({
    ok: true as const,
    version: deps.config.APP_VERSION,
  }));

  app.get('/me', { schema: { tags: ['user'], response: { 200: MeResponseSchema, ...errors } } }, async (req) => {
    const u = await deps.repo.getUser(req.auth!.userId);
    if (!u) throw notFound('User');
    return { userId: u.id, role: u.role, name: u.name, lang: u.lang, anmPhone: u.anmPhone };
  });

  app.get('/beneficiaries/match', {
    schema: { tags: ['beneficiaries'], querystring: MatchQuerySchema, response: { 200: MatchResponseSchema, ...errors } },
  }, async (req) => ({ matches: await deps.repo.matchBeneficiaries(requireAsha(req), req.query.q, 3) }));

  // Someone not yet on her list. The phone picks the id (it may have been created offline), so a
  // repeat with the same id returns the same person; an id owned by another ASHA is refused.
  app.post('/beneficiaries', {
    schema: { tags: ['beneficiaries'], body: CreateBeneficiaryRequestSchema, response: { 201: BeneficiarySchema, ...errors } },
  }, async (req, reply) => {
    const ashaId = requireAsha(req);
    const b = req.body;
    if (b.dob > indiaToday(now())) throw new AppError(400, 'VALIDATION', 'Date of birth is in the future', 'dob');
    const existing = await deps.repo.getBeneficiary(b.id);
    if (existing && existing.ashaId !== ashaId) throw new AppError(409, 'CONFLICT', 'This id is already used', 'id');
    if (!existing) await deps.repo.insertBeneficiary({ ...b, ashaId });
    const { ashaId: _a, ...saved } = existing ?? { ...b, ashaId };
    return reply.code(201).send(saved);
  });

  app.get('/beneficiaries/newborns', {
    schema: { tags: ['beneficiaries'], response: { 200: NewbornsResponseSchema, ...errors } },
  }, async (req) => {
    const today = indiaToday(now());
    const all = await deps.repo.listBeneficiaries(requireAsha(req));
    const beneficiaries = all
      .filter((b) => {
        const d = dayOfLife(b.dob, today);
        return d >= 1 && d <= 42;
      })
      .map(({ ashaId: _a, ...b }) => b);
    return { beneficiaries };
  });

  app.get('/due-today', { schema: { tags: ['beneficiaries'], response: { 200: DueTodayResponseSchema, ...errors } } }, async (req) => {
    const date = indiaToday(now());
    return { date, items: await dueToday(deps.repo, requireAsha(req), date) };
  });

  app.post('/audio/upload-url', {
    schema: { tags: ['audio'], body: AudioUploadRequestSchema, response: { 200: AudioUploadResponseSchema, ...errors } },
  }, async (req) => {
    const userId = requireAsha(req);
    const path = `${userId}/${req.body.kind}/${randomUUID()}.${EXT[req.body.contentType]}`;
    const { uploadUrl } = await deps.storage.createUploadUrl(path);
    await deps.repo.insertAudio({
      path, userId, kind: req.body.kind, contentType: req.body.contentType, bytes: req.body.bytes,
      createdAt: now().toISOString(), deletedAt: null,
    });
    return { path, uploadUrl, expiresAt: new Date(now().getTime() + 2 * 3600_000).toISOString() };
  });

  app.post('/stt', {
    bodyLimit: 5_000_000,
    schema: { tags: ['speech'], querystring: SttQuerySchema, response: { 200: SttResponseSchema, ...errors } },
  }, async (req) => {
    requireAsha(req);
    const ct = req.headers['content-type'] ?? '';
    if (!Buffer.isBuffer(req.body) || !ct.startsWith('audio/')) throw new AppError(415, 'UNSUPPORTED_MEDIA', 'Send raw audio with an audio/* content type');
    return deps.stt.transcribe(req.body, ct, req.query.lang, AbortSignal.timeout(8_000));
  });

  app.post('/tts', { schema: { tags: ['speech'], body: TtsRequestSchema, response: { 200: TtsResponseSchema, ...errors } } }, async (req) => {
    requireAsha(req);
    const { audio, mime } = await deps.tts.synthesize(req.body.text, req.body.lang, req.body.rate, AbortSignal.timeout(6_000));
    return { audioBase64: audio.toString('base64'), mime };
  });

  // SMS delivery reports from the provider. Authenticated with a shared token instead of a user JWT.
  app.post('/webhooks/sms-dlr', {
    config: { public: true, noIdempotency: true },
    schema: {
      hide: true,
      querystring: z.object({ token: z.string() }),
      body: z.object({ providerId: z.string(), status: z.enum(['delivered', 'failed']) }),
      response: { 200: z.object({ ok: z.boolean() }), ...errors },
    },
  }, async (req) => {
    if (!deps.config.SMS_DLR_TOKEN || req.query.token !== deps.config.SMS_DLR_TOKEN) throw new AppError(401, 'UNAUTHENTICATED', 'Bad token');
    const alert = await deps.repo.getAlertByProviderId(req.body.providerId);
    if (alert) await deps.repo.updateAlert(alert.id, { status: req.body.status });
    return { ok: Boolean(alert) };
  });

};
