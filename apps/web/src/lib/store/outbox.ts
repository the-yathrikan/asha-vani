import type { CreateBeneficiaryRequest, Lang, SubmitCbacRequest, SubmitVisitRequest } from '@asha/shared';
import { idbDelete, idbGet, idbKeys, idbPut, seal, sealJson, unseal, unsealJson, type Sealed } from './idb';

/**
 * Background queue of forms waiting to reach the server. The item id is the
 * Idempotency-Key, so a retry after a lost response can never create a duplicate.
 */
export type OutboxPayload =
  | { kind: 'cbac'; body: SubmitCbacRequest; needsExtraction: boolean; sex?: 'male' | 'female' }
  | { kind: 'visit'; body: SubmitVisitRequest; needsExtraction: boolean }
  /** Someone new she registered; always sent before any form that names them. */
  | { kind: 'beneficiary'; body: CreateBeneficiaryRequest };

export interface OutboxItem {
  id: string;
  audioKey: string;
  payload: OutboxPayload;
  audio: Blob | null;
  attempts: number;
  lastError: string | null;
}

interface StoredItem {
  id: string;
  audioKey: string;
  createdAt: number;
  attempts: number;
  lastError: string | null;
  /** Visible without decrypting, for the "Saved on phone" badge. */
  beneficiaryId: string;
  kind: OutboxPayload['kind'];
  payload: Sealed;
  audio: Sealed | null;
  audioType: string | null;
}

export async function enqueue(id: string, payload: OutboxPayload, audio: Blob | null): Promise<void> {
  const item: StoredItem = {
    id,
    audioKey: crypto.randomUUID(),
    createdAt: Date.now(),
    attempts: 0,
    lastError: null,
    beneficiaryId: payload.kind === 'beneficiary' ? payload.body.id : payload.body.beneficiaryId,
    kind: payload.kind,
    payload: await sealJson(payload),
    audio: audio ? await seal(await audio.arrayBuffer()) : null,
    audioType: audio?.type ?? null,
  };
  await idbPut('outbox', id, item);
  // Ask the service worker for a Background Sync wake-up where supported.
  try {
    // getRegistration(), not .ready: .ready never resolves before a service worker is active (first visit).
    const reg = (await navigator.serviceWorker?.getRegistration()) as (ServiceWorkerRegistration & { sync?: { register(tag: string): Promise<void> } }) | undefined;
    if (reg?.active) await reg.sync?.register('asha-outbox');
  } catch {
    /* not supported: the online/interval triggers still run */
  }
}

export async function pendingSummary(): Promise<{ id: string; beneficiaryId: string; kind: OutboxPayload['kind']; lastError: string | null; createdAt: number }[]> {
  const out = [];
  for (const k of await idbKeys('outbox')) {
    const s = await idbGet<StoredItem>('outbox', String(k));
    if (s) out.push({ id: s.id, beneficiaryId: s.beneficiaryId, kind: s.kind, lastError: s.lastError, createdAt: s.createdAt });
  }
  return out;
}

export async function loadItem(id: string): Promise<OutboxItem | null> {
  const s = await idbGet<StoredItem>('outbox', id);
  if (!s) return null;
  const payload = await unsealJson<OutboxPayload>(s.payload);
  const audio = s.audio ? new Blob([await unseal(s.audio)], { type: s.audioType ?? 'audio/webm' }) : null;
  return { id: s.id, audioKey: s.audioKey, payload, audio, attempts: s.attempts, lastError: s.lastError };
}

/** Persists progress (e.g. audio uploaded, extraction merged) so a crash mid-sync does not redo it differently. */
export async function updateItem(item: OutboxItem): Promise<void> {
  const s = await idbGet<StoredItem>('outbox', item.id);
  if (!s) return;
  await idbPut('outbox', item.id, {
    ...s,
    attempts: item.attempts,
    lastError: item.lastError,
    payload: await sealJson(item.payload),
    audio: item.audio ? s.audio : null,
  });
}

export async function removeItem(id: string) {
  await idbDelete('outbox', id);
}

export type { Lang };
