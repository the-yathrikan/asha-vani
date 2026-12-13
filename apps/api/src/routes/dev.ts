import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { MemoryStorage } from '../adapters/storage';
import type { Deps } from '../deps';
import { AppError } from '../errors';
import { MemoryRepo } from '../repo/memory';

/**
 * Development-only routes (AUTH_MODE=dev, never in production): phone + fixed OTP login
 * standing in for Supabase phone OTP, local audio storage, and a state probe for e2e tests.
 */
export const DEV_OTP = '123456';

export const devRoutes = (deps: Deps): FastifyPluginAsync => async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const repo = deps.repo as MemoryRepo;

  app.post('/dev/login', {
    config: { public: true },
    schema: {
      hide: true,
      body: z.object({ phone: z.string().regex(/^\+91\d{10}$/), otp: z.string(), lang: z.enum(['mr', 'hi', 'ml']).optional() }),
      response: { 200: z.object({ accessToken: z.string(), userId: z.string() }) },
    },
  }, async (req) => {
    if (req.body.otp !== DEV_OTP) throw new AppError(401, 'BAD_OTP', 'Wrong OTP', 'otp');
    let user = [...repo.users.values()].find((u) => u.phone === req.body.phone);
    if (!user) {
      // Sign-up: new ASHA, linked to the demo ANM.
      user = { id: crypto.randomUUID(), phone: req.body.phone, name: 'New ASHA', role: 'asha', lang: req.body.lang ?? 'mr', anmPhone: '+919800000002' };
      repo.users.set(user.id, user);
    } else if (req.body.lang) {
      user.lang = req.body.lang;
    }
    return { accessToken: await deps.devIssuer!.issue(user.id, user.role), userId: user.id };
  });

  if (deps.storage instanceof MemoryStorage) {
    const storage = deps.storage;
    app.addContentTypeParser('application/octet-stream', { parseAs: 'buffer', bodyLimit: 5_000_000 }, (_r, b, done) => done(null, b));
    app.put('/dev/storage/*', { config: { public: true }, bodyLimit: 5_000_000, schema: { hide: true } }, async (req) => {
      storage.objects.set((req.params as { '*': string })['*'], req.body as Buffer);
      return { ok: true };
    });
    app.get('/dev/storage/*', { config: { public: true }, schema: { hide: true } }, async (req, reply) => {
      const obj = storage.objects.get((req.params as { '*': string })['*']);
      if (!obj) throw new AppError(404, 'NOT_FOUND', 'No such object');
      return reply.type('audio/webm').send(obj);
    });
  }

  app.get('/dev/state', { config: { public: true }, schema: { hide: true } }, async () => ({
    cbac: repo.cbac.map((c) => ({ id: c.id, clientId: c.clientId, beneficiaryId: c.beneficiaryId, score: c.score.total, offline: c.offline, fields: c.fields })),
    visits: repo.visits.map((v) => ({ id: v.id, clientId: v.clientId, beneficiaryId: v.beneficiaryId, visitDay: v.visitDay, dangerSigns: v.dangerSigns })),
    beneficiaries: [...repo.beneficiaries.values()].map((b) => ({ id: b.id, name: b.name, sex: b.sex, dob: b.dob, ashaId: b.ashaId })),
    alerts: repo.alerts.map((a) => ({ id: a.id, status: a.status, smsText: a.smsText })),
    audio: repo.audio.size,
  }));
};
