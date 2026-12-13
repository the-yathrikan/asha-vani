import {
  CBAC_FIELDS, type ExtractCbacResponse, type ExtractNewbornResponse, type StoredCbacFields, cbacScore, valuesOf,
} from '@asha/shared';
import { api, HttpError, OfflineError, TimeoutError, uploadAudio } from './api';
import { loadItem, pendingSummary, removeItem, updateItem, type OutboxItem } from './store/outbox';

type Listener = () => void;
const listeners = new Set<Listener>();
export function onSyncChange(fn: Listener) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}
const notify = () => listeners.forEach((l) => l());

/** Fills only the fields she left empty offline; anything she tapped stays as she said it. */
function mergeOfflineCbac(fields: StoredCbacFields, ext: ExtractCbacResponse): StoredCbacFields {
  const at = new Date().toISOString();
  const out = { ...fields } as Record<string, StoredCbacFields[keyof StoredCbacFields]>;
  for (const f of CBAC_FIELDS) {
    const e = ext.fields[f];
    if (fields[f].value === null && e.value !== null) out[f] = { ...e, edits: [...fields[f].edits, { from: null, to: e.value, at, via: 'sync' }] } as never;
  }
  return out as StoredCbacFields;
}

async function syncItem(item: OutboxItem): Promise<void> {
  const p = item.payload;
  if (p.kind === 'beneficiary') {
    await api('/beneficiaries', { body: p.body, idempotencyKey: item.id });
    return;
  }
  // 1. Re-run extraction for forms captured offline (the server LLM is better than the phone's rules).
  if (p.needsExtraction && p.body.transcript.trim()) {
    if (p.kind === 'cbac') {
      const ext = await api<ExtractCbacResponse>('/extract/cbac', {
        // Extraction stores nothing, so a fresh key per attempt is fine.
        body: { transcript: p.body.transcript, lang: p.body.lang, beneficiaryId: p.body.beneficiaryId },
      });
      p.body.fields = mergeOfflineCbac(p.body.fields, ext);
      p.body.clientScore = cbacScore(valuesOf(p.body.fields)).total;
    } else {
      const ext = await api<ExtractNewbornResponse>('/extract/newborn', { body: { transcript: p.body.transcript, lang: p.body.lang } });
      // Signs found only now still need her confirmation: stored unconfirmed, never dropped.
      for (const d of ext.dangerSigns) {
        if (!p.body.dangerSigns.some((x) => x.sign === d.sign)) p.body.dangerSigns.push({ sign: d.sign, sourceText: d.sourceText, certainty: 'uncertain', confirmed: false });
      }
    }
    p.needsExtraction = false;
    await updateItem(item);
  }
  // 2. Audio.
  if (item.audio && !p.body.audioPath) {
    p.body.audioPath = await uploadAudio(item.audio, p.kind === 'cbac' ? 'cbac' : 'newborn', item.audioKey);
    await updateItem(item);
  }
  // 3. The form itself, keyed by the item id.
  await api(p.kind === 'cbac' ? '/cbac' : '/visits', { body: p.body, idempotencyKey: item.id });
}

let running: Promise<void> | null = null;
const submitted = new Set<string>();
export const wasSubmitted = (beneficiaryId: string) => submitted.has(beneficiaryId);

/** Sends everything in the outbox. Safe to call any time, from any trigger, as often as you like. */
export function syncNow(): Promise<void> {
  running ??= (async () => {
    try {
      // New people first, then forms in the order she saved them; a form waits while its person is not on the server yet.
      const order = (await pendingSummary()).sort((a, b) => Number(b.kind === 'beneficiary') - Number(a.kind === 'beneficiary') || a.createdAt - b.createdAt);
      const unsent = new Set<string>();
      for (const s of order) {
        if (s.kind !== 'beneficiary' && unsent.has(s.beneficiaryId)) continue;
        const item = await loadItem(s.id);
        if (!item) continue;
        try {
          await syncItem(item);
          await removeItem(item.id);
          if (s.kind !== 'beneficiary') submitted.add(s.beneficiaryId);
          notify();
        } catch (e) {
          if (e instanceof OfflineError || e instanceof TimeoutError) return; // try again later
          if (s.kind === 'beneficiary') unsent.add(s.beneficiaryId);
          item.attempts += 1;
          item.lastError = e instanceof HttpError ? e.body.code : 'ERROR';
          await updateItem(item);
          if (e instanceof HttpError && e.status === 409 && e.body.code === 'IN_PROGRESS') return;
        }
      }
    } finally {
      running = null;
      notify();
    }
  })();
  return running;
}

/** Triggers: coming online, the service worker's Background Sync, returning to the app, and every 30 s. */
export function startSyncTriggers() {
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void syncNow());
  navigator.serviceWorker?.addEventListener('message', (e) => (e.data as { type?: string })?.type === 'sync-outbox' && void syncNow());
  setInterval(() => navigator.onLine && void syncNow(), 30_000);
  void syncNow();
}
