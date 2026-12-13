import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { localIssuer } from '../src/auth';
import { DEMO, DEMO_ANM_ID, DEMO_ASHA_ID, OTHER_ASHA_ID } from '../src/repo/seed';
import { purgeAudio } from '../src/jobs/purgeAudio';
import type { LlmAdapter } from '../src/adapters/llm';
import type { ExtractCbacResponse, ExtractNewbornResponse } from '@asha/shared';
import { cbacSubmission, setup } from './helpers';

const RAMESH = 'Ramesh, age 48, smokes bidi daily, waist 92 cm, no cough or fever, mother had diabetes.';
const NEWBORN_MR = 'बाळाचे पाय थंड लागतात, नीट दूध ओढत नाही';

describe('auth', () => {
  it('health, healthz and openapi are public', async () => {
    const { get, app } = await setup({ CORS_ORIGINS: 'https://asha.vercel.app/,https://*.vercel.app' });
    expect((await get('/health', {})).json()).toEqual({ ok: true, version: '0.1.0' });
    expect((await get('/healthz', {})).json()).toEqual({ ok: true, version: '0.1.0' });
    const corsOk = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://asha-preview.vercel.app' } });
    expect(corsOk.headers['access-control-allow-origin']).toBe('https://asha-preview.vercel.app');
    const corsDenied = await app.inject({ method: 'GET', url: '/health', headers: { origin: 'https://evil.example' } });
    expect(corsDenied.headers['access-control-allow-origin']).toBeUndefined();
    const spec = (await get('/openapi.json', {})).json();
    expect(Object.keys(spec.paths)).toEqual(expect.arrayContaining(['/health', '/healthz', '/extract/cbac', '/cbac', '/visits', '/alerts', '/due-today', '/beneficiaries/match']));
  });

  it('rejects missing, malformed, foreign-signed, expired and wrong-issuer tokens with one error shape', async () => {
    const { get, post } = await setup();
    const foreign = await localIssuer();
    const cases: Record<string, string>[] = [
      {},
      { authorization: 'Basic abc' },
      { authorization: 'Bearer not-a-jwt' },
      { authorization: `Bearer ${await foreign.issue(DEMO.ramesh)}` },
    ];
    for (const h of cases) {
      const r = await get('/me', h);
      expect(r.statusCode).toBe(401);
      expect(r.json()).toEqual({ code: 'UNAUTHENTICATED', message: expect.any(String) });
    }
    // Auth runs before body validation: an invalid body without a token is still 401, not 400.
    expect((await post('/cbac', { junk: true }, randomUUID(), {})).statusCode).toBe(401);
  });

  it('rejects expired and wrong-issuer tokens from the right key', async () => {
    const { deps, get } = await setup();
    const expired = await deps.devIssuer!.issue(DEMO.ramesh, 'asha', { expiresIn: '-2m' });
    const wrongIss = await deps.devIssuer!.issue(DEMO.ramesh, 'asha', { issuer: 'https://evil.example/auth/v1' });
    for (const t of [expired, wrongIss]) expect((await get('/me', { authorization: `Bearer ${t}` })).statusCode).toBe(401);
  });

  it('ANM tokens cannot create forms', async () => {
    const { deps, post } = await setup();
    const anm = { authorization: `Bearer ${await deps.devIssuer!.issue(DEMO_ANM_ID, 'anm')}` };
    const r = await post('/cbac', cbacSubmission(DEMO.ramesh), randomUUID(), anm);
    expect(r.statusCode).toBe(403);
    expect(r.json().code).toBe('FORBIDDEN');
  });
});

describe('idempotency', () => {
  it('requires a UUID Idempotency-Key on every POST', async () => {
    const { app, auth } = await setup();
    const r = await app.inject({ method: 'POST', url: '/cbac', payload: cbacSubmission(DEMO.ramesh), headers: auth });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toMatchObject({ code: 'IDEMPOTENCY_KEY_REQUIRED', field: 'idempotency-key' });
    const r2 = await app.inject({ method: 'POST', url: '/cbac', payload: cbacSubmission(DEMO.ramesh), headers: { ...auth, 'idempotency-key': 'abc' } });
    expect(r2.statusCode).toBe(400);
  });

  it('an offline retry with the same key replays the response and never duplicates the form', async () => {
    const { post, repo } = await setup();
    const key = randomUUID();
    const body = cbacSubmission(DEMO.ramesh);
    const first = await post('/cbac', body, key);
    const second = await post('/cbac', body, key);
    const third = await post('/cbac', body, key);
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(201);
    expect(second.headers['idempotent-replay']).toBe('true');
    expect(second.json()).toEqual(first.json());
    expect(third.json().id).toBe(first.json().id);
    expect(repo.cbac).toHaveLength(1);
    expect(repo.cbac[0]!.clientId).toBe(key);
  });

  it('same key with a different body is a conflict; an in-flight key asks to retry', async () => {
    const { post, repo } = await setup();
    const key = randomUUID();
    await post('/cbac', cbacSubmission(DEMO.ramesh), key);
    const r = await post('/cbac', { ...cbacSubmission(DEMO.ramesh), transcript: 'other' }, key);
    expect(r.statusCode).toBe(409);
    expect(r.json().code).toBe('IDEMPOTENCY_MISMATCH');
    const body = cbacSubmission(DEMO.ramesh);
    const k2 = randomUUID();
    const [a, b] = await Promise.all([post('/cbac', body, k2), post('/cbac', body, k2)]);
    expect([a.statusCode, b.statusCode]).toEqual([201, 201]);
    expect(b.json().id).toBe(a.json().id);
    expect(repo.cbac).toHaveLength(2);
    // A key whose first request is still running (reserved, no response yet).
    const k3 = randomUUID();
    const { createHash } = await import('node:crypto');
    await repo.reserveIdempotency('11111111-1111-4111-8111-111111111111', k3, 'POST /cbac', createHash('sha256').update(JSON.stringify(body)).digest('hex'));
    const busy = await post('/cbac', body, k3);
    expect(busy.statusCode).toBe(409);
    expect(busy.json().code).toBe('IN_PROGRESS');
    repo.idem.get(`11111111-1111-4111-8111-111111111111:${k3}`)!.createdAt -= 61_000;
    expect((await post('/cbac', body, k3)).statusCode).toBe(201);
  });

  it('a server error releases the key so the retry can succeed', async () => {
    const { post, repo } = await setup();
    const key = randomUUID();
    const original = repo.insertCbac.bind(repo);
    repo.insertCbac = async () => { throw new Error('db down'); };
    const failed = await post('/cbac', cbacSubmission(DEMO.ramesh), key);
    expect(failed.statusCode).toBe(500);
    expect(failed.json()).toEqual({ code: 'INTERNAL', message: 'Something went wrong' });
    repo.insertCbac = original;
    expect((await post('/cbac', cbacSubmission(DEMO.ramesh), key)).statusCode).toBe(201);
    expect(repo.cbac).toHaveLength(1);
  });
});

describe('CBAC flow', () => {
  it('extracts the Ramesh example with sex from the record; alcohol and exercise are missing', async () => {
    const { post } = await setup();
    const r = await post('/extract/cbac', { transcript: RAMESH, lang: 'mr', beneficiaryId: DEMO.ramesh });
    expect(r.statusCode).toBe(200);
    const x = r.json() as ExtractCbacResponse;
    expect(x.name.value).toBe('Ramesh');
    expect(x.fields.sex).toEqual({ value: 'male', sourceText: null, confidence: 1 });
    expect(x.fields.age).toMatchObject({ value: 48, sourceText: 'age 48' });
    expect(x.fields.waistCm.value).toBe(92);
    expect(x.missing).toEqual(['alcoholDaily', 'exercise150']);
    expect(x.conflicts).toEqual([]);
    expect(x.score.total).toBe(6);
    expect(x.language).toMatchObject({ detected: 'en', differsFromSetting: false });
  });

  it('correction mode updates only the corrected field', async () => {
    const { post } = await setup();
    const first = (await post('/extract/cbac', { transcript: RAMESH, lang: 'mr', sex: 'male' })).json() as ExtractCbacResponse;
    const r = await post('/extract/cbac', { transcript: 'waist is 94', lang: 'mr', mode: 'correction', currentForm: first.fields });
    const x = r.json() as ExtractCbacResponse;
    expect(x.changed).toEqual(['waistCm']);
    expect(x.fields.waistCm.value).toBe(94);
    expect(x.fields.age).toEqual(first.fields.age);
    expect(x.name.value).toBeNull();
    const bad = await post('/extract/cbac', { transcript: 'waist is 94', lang: 'mr', mode: 'correction' });
    expect(bad.json()).toMatchObject({ code: 'VALIDATION', field: 'currentForm' });
  });

  it('returns out-of-range values and contradictions', async () => {
    const { post } = await setup();
    const x = (await post('/extract/cbac', { transcript: 'Ramesh, never smoked, smokes bidi daily, waist 920 cm, age 25', lang: 'mr' })).json() as ExtractCbacResponse;
    expect(x.outOfRange.map((o) => [o.field, o.heardValue])).toEqual([['age', 25], ['waistCm', 920]]);
    expect(x.fields.waistCm.value).toBeNull();
    expect(x.conflicts).toEqual([{ field: 'tobacco', options: [{ value: 'never', sourceText: 'never smoked' }, { value: 'daily', sourceText: 'smokes bidi daily' }] }]);
    expect(x.fields.tobacco.value).toBeNull();
  });

  it('flags a language different from her setting', async () => {
    const { post } = await setup();
    const x = (await post('/extract/cbac', { transcript: 'रमेश की उम्र 48 है, रोज़ शराब पीता है', lang: 'mr' })).json() as ExtractCbacResponse;
    expect(x.language).toMatchObject({ detected: 'hi', differsFromSetting: true });
    expect(x.fields.alcoholDaily.value).toBe(true);
  });

  it('server recomputes the score and is authoritative', async () => {
    const { post, repo } = await setup();
    const x = (await post('/extract/cbac', { transcript: RAMESH, lang: 'mr', beneficiaryId: DEMO.ramesh })).json() as ExtractCbacResponse;
    const body = cbacSubmission(DEMO.ramesh, x);
    body.fields.alcoholDaily = { value: false, sourceText: 'नाही', confidence: 1, edits: [{ from: null, to: false, at: body.capturedAt, via: 'voice' }] };
    body.fields.exercise150 = { value: false, sourceText: 'नाही', confidence: 1, edits: [] };
    const r = await post('/cbac', { ...body, clientScore: 3 });
    expect(r.statusCode).toBe(201);
    expect(r.json()).toMatchObject({ refer: true, scoreMismatch: true, status: 'submitted', score: { total: 7, complete: true } });
    expect(repo.cbac[0]!.fields.alcoholDaily.edits).toHaveLength(1);
    expect(repo.cbac[0]!.formDate).toBe('2026-11-28');
  });

  it('ASHAs cannot touch other ASHAs\' beneficiaries or audio', async () => {
    const { post, deps } = await setup();
    expect((await post('/cbac', cbacSubmission(DEMO.otherAshas))).statusCode).toBe(404);
    expect((await post('/extract/cbac', { transcript: RAMESH, lang: 'mr', beneficiaryId: DEMO.otherAshas })).statusCode).toBe(404);
    const r = await post('/cbac', { ...cbacSubmission(DEMO.ramesh), audioPath: `${OTHER_ASHA_ID}/cbac/x.webm` });
    expect(r.statusCode).toBe(403);
    expect(r.json().field).toBe('audioPath');
    const other = { authorization: `Bearer ${await deps.devIssuer!.issue(OTHER_ASHA_ID)}` };
    expect((await post('/visits', { beneficiaryId: DEMO.babyOfLata }, randomUUID(), other)).statusCode).toBe(400);
  });

  it('validation errors use the single error shape with a field', async () => {
    const { post } = await setup();
    const r = await post('/extract/cbac', { transcript: 'x', lang: 'ta' });
    expect(r.statusCode).toBe(400);
    expect(r.json()).toEqual({ code: 'VALIDATION', message: expect.any(String), field: 'lang' });
  });
});

describe('newborn flow', () => {
  it('detects danger signs in her words and lists unmentioned checks', async () => {
    const { post } = await setup();
    const x = (await post('/extract/newborn', { transcript: NEWBORN_MR, lang: 'mr', beneficiaryId: DEMO.babyOfLata })).json() as ExtractNewbornResponse;
    expect(x.dangerSigns.map((d) => [d.sign, d.sourceText, d.certainty])).toEqual([
      ['notFeeding', 'नीट दूध ओढत नाही', 'matched'],
      ['cold', 'बाळाचे पाय थंड लागतात', 'matched'],
    ]);
    expect(x.unmentionedChecks).toEqual(['breathing', 'cord']);
    expect(x.language.detected).toBe('mr');
  });

  it('keeps LLM-only signs as uncertain instead of dropping them', async () => {
    const llm: LlmAdapter = {
      name: 'fake',
      generateJson: async () => ({ language: 'mr', dangerSigns: [{ sign: 'lethargic', sourceText: 'झोपून असतं', confidence: 0.5 }], mentionedChecks: ['breathing'], note: '' }),
    };
    const { post } = await setup({}, { llm });
    const x = (await post('/extract/newborn', { transcript: 'बाळ दिवसभर झोपून असतं', lang: 'mr' })).json() as ExtractNewbornResponse;
    expect(x.dangerSigns).toEqual([{ sign: 'lethargic', sourceText: 'झोपून असतं', certainty: 'uncertain', needsConfirmation: true, source: 'llm' }]);
    expect(x.mentionedChecks).toEqual(['breathing']);
    expect(x.note).toBe('बाळ दिवसभर झोपून असतं');
  });

  it('Alert ANM sends an SMS with initials and a 30-day audio link, then the visit is saved', async () => {
    const { post, get, sms, repo } = await setup();
    const upload = (await post('/audio/upload-url', { kind: 'newborn', contentType: 'audio/webm', bytes: 1000 })).json();
    expect(upload.path).toMatch(/^11111111-1111-4111-8111-111111111111\/newborn\/.+\.webm$/);
    const alert = await post('/alerts', { beneficiaryId: DEMO.babyOfLata, visitDay: 3, dangerSigns: ['cold', 'notFeeding'], audioPath: upload.path });
    expect(alert.statusCode).toBe(201);
    expect(alert.json().status).toBe('sent');
    expect(sms.sent).toHaveLength(1);
    expect(sms.sent[0]!.to).toBe('+919800000002');
    expect(sms.sent[0]!.text).toContain('newborn of B.O.L.S. (visit day 3)');
    expect(sms.sent[0]!.text).not.toContain('Lata');
    const exp = Number(new URL(sms.sent[0]!.vars.link).searchParams.get('exp'));
    expect(exp - Date.now()).toBeGreaterThan(29.9 * 86_400_000);
    expect(repo.alerts[0]).toMatchObject({ status: 'sent', attempts: 1 });

    const due = (await get('/due-today')).json();
    expect(due.items.find((i: { kind: string }) => i.kind === 'newborn')).toMatchObject({ visitDay: 3, status: 'due' });
    const visit = await post('/visits', {
      beneficiaryId: DEMO.babyOfLata, visitDay: 3, lang: 'mr', transcript: NEWBORN_MR, note: NEWBORN_MR, audioPath: upload.path,
      dangerSigns: [{ sign: 'cold', sourceText: 'पाय थंड', certainty: 'matched', confirmed: true }],
      mentionedChecks: ['temperature', 'feeding'], unmentionedChecks: ['breathing', 'cord'], capturedAt: new Date().toISOString(), offline: false,
    });
    expect(visit.statusCode).toBe(201);
    const after = (await get('/due-today')).json();
    expect(after.items.find((i: { kind: string }) => i.kind === 'newborn')).toMatchObject({ status: 'submitted' });
  });

  it('stores a failed SMS and reports it', async () => {
    const { post, sms, repo } = await setup();
    sms.failNext = 1;
    const r = await post('/alerts', { beneficiaryId: DEMO.babyOfLata, visitDay: 3, dangerSigns: ['cold'], audioPath: null });
    expect(r.json().status).toBe('failed');
    expect(repo.alerts[0]).toMatchObject({ status: 'failed', attempts: 1, lastError: 'simulated SMS failure' });
  });

  it('retries a failed SMS in the background with backoff', async () => {
    const { post, sms, repo } = await setup({}, { smsBackoffMs: [10, 10] });
    sms.failNext = 2;
    const r = await post('/alerts', { beneficiaryId: DEMO.babyOfLata, visitDay: 3, dangerSigns: ['cold'], audioPath: null });
    expect(r.json().status).toBe('queued');
    await new Promise((res) => setTimeout(res, 100));
    expect(repo.alerts[0]).toMatchObject({ status: 'sent', attempts: 3 });
  });

  it('delivery reports update the alert status', async () => {
    const { app, post, repo } = await setup({ SMS_DLR_TOKEN: 'tok' });
    await post('/alerts', { beneficiaryId: DEMO.babyOfLata, visitDay: 3, dangerSigns: ['cold'], audioPath: null });
    const bad = await app.inject({ method: 'POST', url: '/webhooks/sms-dlr?token=x', payload: { providerId: 'console-1', status: 'delivered' } });
    expect(bad.statusCode).toBe(401);
    const ok = await app.inject({ method: 'POST', url: '/webhooks/sms-dlr?token=tok', payload: { providerId: 'console-1', status: 'delivered' } });
    expect(ok.json()).toEqual({ ok: true });
    expect(repo.alerts[0]!.status).toBe('delivered');
  });
});

describe('lookups', () => {
  it('matches names by sound across scripts, only within her households', async () => {
    const { get } = await setup();
    const r = (await get(`/beneficiaries/match?q=${encodeURIComponent('रमेश')}`)).json();
    expect(r.matches.map((m: { name: string }) => m.name)).toEqual(['Ramesh Patil', 'Ramesh Pawar', 'Rakesh More']);
    expect((await get('/beneficiaries/match?q=')).statusCode).toBe(400);
  });

  it('creates someone not on her list with the phone\'s id, idempotently, and then matches and accepts forms for them', async () => {
    const { get, post, repo, deps } = await setup();
    const id = randomUUID();
    const body = { id, name: 'Rajesh Kale', householdNo: '', sex: 'male', dob: '1986-12-13' };
    const r = await post('/beneficiaries', body);
    expect(r.statusCode).toBe(201);
    expect(r.json()).toEqual(body);
    expect(repo.beneficiaries.get(id)!.ashaId).toBe(DEMO_ASHA_ID);
    // A retry with a new key (e.g. after the outbox lost the response) returns the same person, not a duplicate.
    expect((await post('/beneficiaries', body)).json()).toEqual(body);
    expect([...repo.beneficiaries.values()].filter((b) => b.name === 'Rajesh Kale')).toHaveLength(1);
    expect((await get(`/beneficiaries/match?q=${encodeURIComponent('राजेश')}`)).json().matches[0].id).toBe(id);
    expect((await post('/cbac', { ...cbacSubmission(id), capturedAt: new Date().toISOString() })).statusCode).toBe(201);

    // An id another ASHA already uses is refused; a future birth date is refused.
    const other = [...repo.beneficiaries.values()].find((b) => b.ashaId === OTHER_ASHA_ID)!;
    expect((await post('/beneficiaries', { ...body, id: other.id })).json()).toMatchObject({ code: 'CONFLICT', field: 'id' });
    expect((await post('/beneficiaries', { ...body, id: randomUUID(), dob: '2999-01-01' })).json()).toMatchObject({ code: 'VALIDATION', field: 'dob' });
    expect((await post('/beneficiaries', { ...body, id: randomUUID(), name: ' ' })).statusCode).toBe(400);

    // Only ASHAs register people.
    const anm = { authorization: `Bearer ${await deps.devIssuer!.issue(DEMO_ANM_ID, 'anm')}` };
    expect((await post('/beneficiaries', { ...body, id: randomUUID() }, randomUUID(), anm)).statusCode).toBe(403);
  });

  it('registers a new baby that then shows up as a newborn', async () => {
    const { get, post } = await setup();
    const id = randomUUID();
    const today = new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);
    await post('/beneficiaries', { id, name: 'Baby of Sunita Jadhav', householdNo: '', sex: 'female', dob: today });
    expect((await get('/beneficiaries/newborns')).json().beneficiaries.map((b: { id: string }) => b.id)).toContain(id);
  });

  it('due today lists newborn visits first, then CBAC, and marks submitted forms', async () => {
    const { get, post } = await setup();
    const before = (await get('/due-today')).json();
    expect(before.items[0]).toMatchObject({ kind: 'newborn', visitDay: 3, status: 'due' });
    expect(before.items.filter((i: { kind: string }) => i.kind === 'cbac')).toHaveLength(4);
    await post('/cbac', { ...cbacSubmission(DEMO.ramesh), capturedAt: new Date().toISOString() });
    const after = (await get('/due-today')).json();
    expect(after.items.find((i: { beneficiary: { id: string } }) => i.beneficiary.id === DEMO.ramesh).status).toBe('submitted');
  });

  it('/me returns language and ANM phone', async () => {
    const { get } = await setup();
    expect((await get('/me')).json()).toMatchObject({ role: 'asha', lang: 'mr', anmPhone: '+919800000002' });
  });

  it('speech services report not configured', async () => {
    const { app, auth, post } = await setup();
    expect((await post('/tts', { text: 'नमस्कार', lang: 'mr' })).json().code).toBe('NOT_CONFIGURED');
    const stt = await app.inject({ method: 'POST', url: '/stt?lang=mr', payload: Buffer.from('abc'), headers: { ...auth, 'content-type': 'audio/webm', 'idempotency-key': randomUUID() } });
    expect(stt.statusCode).toBe(501);
  });
});

describe('LLM resilience', () => {
  it('retries once on schema failure', async () => {
    let calls = 0;
    const good = { language: 'en', name: { value: null, sourceText: null, confidence: 0 }, fields: (await import('@asha/shared')).emptyCbacFields(), mentions: [] };
    const llm: LlmAdapter = { name: 'flaky', generateJson: async () => (++calls === 1 ? { nope: true } : good) };
    const { post } = await setup({}, { llm });
    expect((await post('/extract/cbac', { transcript: RAMESH, lang: 'mr' })).statusCode).toBe(200);
    expect(calls).toBe(2);
  });

  it('falls back to the rule extractor on timeout', async () => {
    const llm: LlmAdapter = { name: 'slow', generateJson: (req) => new Promise((_, rej) => req.signal.addEventListener('abort', () => rej(new DOMException('timeout', 'TimeoutError')))) };
    const { post } = await setup({ LLM_TIMEOUT_MS: '50' }, { llm });
    const r = await post('/extract/cbac', { transcript: RAMESH, lang: 'mr' });
    expect(r.statusCode).toBe(200);
    expect(r.json().fields.age.value).toBe(48);
  });
});

describe('ops', () => {
  it('rate limits per user with the error shape', async () => {
    const { get } = await setup({ RATE_LIMIT_PER_MIN: '2' });
    await get('/me');
    await get('/me');
    const r = await get('/me');
    expect(r.statusCode).toBe(429);
    expect(r.json()).toMatchObject({ code: 'RATE_LIMITED' });
  });

  it('nightly job deletes audio older than 30 days', async () => {
    const { deps, repo } = await setup();
    const old = new Date(Date.now() - 31 * 86_400_000).toISOString();
    await repo.insertAudio({ path: 'u/cbac/old.webm', userId: 'u', kind: 'cbac', contentType: 'audio/webm', bytes: 1, createdAt: old, deletedAt: null });
    await repo.insertAudio({ path: 'u/cbac/new.webm', userId: 'u', kind: 'cbac', contentType: 'audio/webm', bytes: 1, createdAt: new Date().toISOString(), deletedAt: null });
    expect(await purgeAudio(deps.repo, deps.storage, 30)).toBe(1);
    expect(repo.audio.get('u/cbac/old.webm')!.deletedAt).not.toBeNull();
    expect(repo.audio.get('u/cbac/new.webm')!.deletedAt).toBeNull();
  });

  it('refuses dev auth or memory repo in production', async () => {
    const { loadConfig } = await import('../src/config');
    expect(() => loadConfig({ NODE_ENV: 'production', AUTH_MODE: 'dev', REPO: 'memory' })).toThrow(/dev auth is not allowed/);
  });
});
