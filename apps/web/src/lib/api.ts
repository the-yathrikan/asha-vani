import type { ApiError } from '@asha/shared';
import { API_TIMEOUT_MS, API_URL } from './config';

export class HttpError extends Error {
  constructor(public readonly status: number, public readonly body: ApiError) {
    super(body.message);
  }
}
/** The request did not finish in 8 s: keep the recording, offer Retry and typing. */
export class TimeoutError extends Error {}
/** No network at all: save on the phone. */
export class OfflineError extends Error {}

let token: string | null = null;
export const getToken = () => token;
let onUnauthorized: () => void = () => {};
export function setToken(t: string | null) {
  token = t;
}
export function setUnauthorizedHandler(fn: () => void) {
  onUnauthorized = fn;
}

export interface RequestOpts {
  method?: 'GET' | 'POST';
  body?: unknown;
  /** Required for POST; the same key on a retry makes the server replay instead of duplicating. */
  idempotencyKey?: string;
  timeoutMs?: number;
}

export async function api<T>(path: string, opts: RequestOpts = {}): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) throw new OfflineError('offline');
  const method = opts.method ?? (opts.body === undefined ? 'GET' : 'POST');
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers['content-type'] = 'application/json';
  if (method === 'POST') headers['idempotency-key'] = opts.idempotencyKey ?? crypto.randomUUID();
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? API_TIMEOUT_MS);
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { method, headers, body: opts.body === undefined ? undefined : JSON.stringify(opts.body), signal: ctrl.signal });
  } catch (e) {
    if (ctrl.signal.aborted) throw new TimeoutError('timeout');
    throw new OfflineError((e as Error).message);
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({ code: 'BAD_RESPONSE', message: res.statusText }));
  if (!res.ok) {
    if (res.status === 401) onUnauthorized();
    throw new HttpError(res.status, data as ApiError);
  }
  return data as T;
}

/** Uploads a recording through a signed URL from the API. Returns the storage path. */
export async function uploadAudio(blob: Blob, kind: 'cbac' | 'newborn', idempotencyKey: string): Promise<string> {
  const contentType = blob.type.startsWith('audio/ogg') ? 'audio/ogg' : blob.type.startsWith('audio/mp4') ? 'audio/mp4' : 'audio/webm';
  const { path, uploadUrl } = await api<{ path: string; uploadUrl: string }>('/audio/upload-url', {
    body: { kind, contentType, bytes: Math.max(1, blob.size) },
    idempotencyKey,
  });
  const res = await fetch(uploadUrl, { method: 'PUT', headers: { 'content-type': contentType }, body: blob });
  // A replayed key returns the same URL; if the object already exists the PUT may be refused, which is fine.
  if (!res.ok && res.status !== 400 && res.status !== 409) throw new OfflineError(`upload ${res.status}`);
  return path;
}
