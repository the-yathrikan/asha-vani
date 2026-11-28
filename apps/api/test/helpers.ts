import { randomUUID } from 'node:crypto';
import { emptyCbacFields, withEdits, type ExtractCbacResponse } from '@asha/shared';
import { buildApp } from '../src/app';
import { ConsoleSms } from '../src/adapters/sms';
import { loadConfig } from '../src/config';
import { createDeps } from '../src/container';
import type { Deps } from '../src/deps';
import type { MemoryRepo } from '../src/repo/memory';
import { DEMO_ASHA_ID } from '../src/repo/seed';

export async function setup(env: Record<string, string> = {}, override: Partial<Deps> = {}) {
  const config = loadConfig({ NODE_ENV: 'test', AUTH_MODE: 'dev', REPO: 'memory', ...env });
  const base = await createDeps(config);
  const sms = new ConsoleSms();
  const deps: Deps = { ...base, sms, smsBackoffMs: [], ...override };
  const app = await buildApp(deps);
  const token = await deps.devIssuer!.issue(DEMO_ASHA_ID);
  const auth = { authorization: `Bearer ${token}` };
  const post = (url: string, payload: unknown, key: string = randomUUID(), headers: Record<string, string> = auth) =>
    app.inject({ method: 'POST', url, payload: payload as object, headers: { ...headers, 'idempotency-key': key } });
  const get = (url: string, headers: Record<string, string> = auth) => app.inject({ method: 'GET', url, headers });
  return { app, deps, repo: deps.repo as MemoryRepo, sms, token, auth, post, get };
}

export function cbacSubmission(beneficiaryId: string, ext?: ExtractCbacResponse) {
  const fields = withEdits(ext?.fields ?? emptyCbacFields());
  return {
    beneficiaryId, lang: 'mr', fields, transcript: 't', audioPath: null, clientScore: 0,
    capturedAt: '2026-11-28T10:00:00+05:30', offline: false,
  };
}
