import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import {
  alertSmsVars, AlertsResponseSchema, cbacScore, CreateAlertRequestSchema, CreateAlertResponseSchema, ExtractCbacRequestSchema, ExtractCbacResponseSchema,
  ExtractNewbornRequestSchema, ExtractNewbornResponseSchema, indiaToday, renderAlertSms, SubmitCbacRequestSchema,
  SubmitCbacResponseSchema, SubmitVisitRequestSchema, SubmitVisitResponseSchema, valuesOf,
} from '@asha/shared';
import type { Deps } from '../deps';
import { AppError } from '../errors';
import { extractCbac, extractNewborn } from '../services/cbac';
import { sendAlertSms } from '../services/alerts';
import { errors, ownAudioPath, ownBeneficiary, requireAsha } from './common';

const AUDIO_LINK_SECONDS = 30 * 24 * 3600;

export const formRoutes = (deps: Deps): FastifyPluginAsync => async (fastify) => {
  const app = fastify.withTypeProvider<ZodTypeProvider>();
  const extractLimit = { rateLimit: { max: 30, timeWindow: '1 minute' } };

  app.post('/extract/cbac', {
    config: extractLimit,
    schema: { tags: ['extract'], body: ExtractCbacRequestSchema, response: { 200: ExtractCbacResponseSchema, ...errors } },
  }, async (req) => {
    const ashaId = requireAsha(req);
    let sex = req.body.sex;
    if (req.body.beneficiaryId) sex ??= (await ownBeneficiary(deps, ashaId, req.body.beneficiaryId)).sex;
    return extractCbac(deps.llm, deps.config.LLM_TIMEOUT_MS, req.log, { ...req.body, sex });
  });

  app.post('/extract/newborn', {
    config: extractLimit,
    schema: { tags: ['extract'], body: ExtractNewbornRequestSchema, response: { 200: ExtractNewbornResponseSchema, ...errors } },
  }, async (req) => {
    const ashaId = requireAsha(req);
    if (req.body.beneficiaryId) await ownBeneficiary(deps, ashaId, req.body.beneficiaryId);
    return extractNewborn(deps.llm, deps.config.LLM_TIMEOUT_MS, req.log, req.body);
  });

  app.post('/cbac', {
    schema: { tags: ['forms'], body: SubmitCbacRequestSchema, response: { 201: SubmitCbacResponseSchema, ...errors } },
  }, async (req, reply) => {
    const ashaId = requireAsha(req);
    const b = req.body;
    await ownBeneficiary(deps, ashaId, b.beneficiaryId);
    ownAudioPath(ashaId, b.audioPath);
    // The server's score is authoritative; the client's is kept for audit.
    const score = cbacScore(valuesOf(b.fields));
    const id = randomUUID();
    await deps.repo.insertCbac({
      id, clientId: req.idempotencyKey!, ashaId, beneficiaryId: b.beneficiaryId, lang: b.lang, fields: b.fields,
      transcript: b.transcript, audioPath: b.audioPath, score, clientScore: b.clientScore, capturedAt: b.capturedAt,
      offline: b.offline, formDate: indiaToday(new Date(b.capturedAt)),
    });
    return reply.code(201).send({ id, score, refer: score.refer, scoreMismatch: score.total !== b.clientScore, status: 'submitted' as const });
  });

  app.post('/visits', {
    schema: { tags: ['forms'], body: SubmitVisitRequestSchema, response: { 201: SubmitVisitResponseSchema, ...errors } },
  }, async (req, reply) => {
    const ashaId = requireAsha(req);
    const b = req.body;
    await ownBeneficiary(deps, ashaId, b.beneficiaryId);
    ownAudioPath(ashaId, b.audioPath);
    const id = randomUUID();
    await deps.repo.insertVisit({ id, clientId: req.idempotencyKey!, ashaId, ...b });
    return reply.code(201).send({ id, status: 'submitted' as const });
  });

  app.get('/alerts', {
    schema: { tags: ['alerts'], response: { 200: AlertsResponseSchema, ...errors } },
  }, async (req) => {
    const rows = await deps.repo.listAlertsForUser(req.auth!.userId);
    const alerts = await Promise.all(
      rows.map(async (a) => {
        const b = await deps.repo.getBeneficiary(a.beneficiaryId);
        const audioUrl = a.audioPath ? await deps.storage.createSignedReadUrl(a.audioPath, AUDIO_LINK_SECONDS).catch(() => null) : null;
        return {
          id: a.id,
          beneficiaryId: a.beneficiaryId,
          beneficiaryName: b?.name ?? 'Beneficiary',
          householdNo: b?.householdNo ?? '',
          toPhone: a.toPhone,
          dangerSigns: a.dangerSigns,
          smsText: a.smsText,
          status: a.status,
          audioUrl,
          createdAt: a.createdAt,
        };
      }),
    );
    return { alerts };
  });

  app.post('/alerts', {
    schema: { tags: ['alerts'], body: CreateAlertRequestSchema, response: { 201: CreateAlertResponseSchema, ...errors } },
  }, async (req, reply) => {
    const ashaId = requireAsha(req);
    const b = req.body;
    const beneficiary = await ownBeneficiary(deps, ashaId, b.beneficiaryId);
    ownAudioPath(ashaId, b.audioPath);
    const user = await deps.repo.getUser(ashaId);
    if (!user?.anmPhone) throw new AppError(409, 'NO_ANM', 'No ANM is linked to your account');
    const audioUrl = b.audioPath ? await deps.storage.createSignedReadUrl(b.audioPath, AUDIO_LINK_SECONDS) : null;
    const vars = alertSmsVars({ beneficiaryName: beneficiary.name, visitDay: b.visitDay, signs: b.dangerSigns, audioUrl, ashaName: user.name });
    const smsText = renderAlertSms(vars);
    const id = randomUUID();
    await deps.repo.insertAlert({
      id, clientId: req.idempotencyKey!, ashaId, beneficiaryId: b.beneficiaryId, toPhone: user.anmPhone, dangerSigns: b.dangerSigns,
      audioPath: b.audioPath, smsText, status: 'queued', attempts: 0, providerId: null, lastError: null,
    });
    const status = await sendAlertSms(deps.repo, deps.sms, id, { to: user.anmPhone, vars, text: smsText }, req.log, deps.smsBackoffMs);
    return reply.code(201).send({ id, status, smsText });
  });
};
