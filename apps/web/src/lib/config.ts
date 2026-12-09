const rawApiUrl = (import.meta.env.VITE_API_URL as string | undefined)?.trim() || 'http://localhost:8080';
export const API_URL: string = rawApiUrl.replace(/\/+$/, '');
export const SUPABASE_URL = ((import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() || '').replace(/\/+$/, '');
export const SUPABASE_ANON_KEY = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() || '';
export const RECORD_FIRST = (import.meta.env.VITE_RECORD_FIRST as string | undefined)?.trim() === '1';
/** Client-side timeout from the spec: after 8 s keep the recording, show Retry and typing. */
export const API_TIMEOUT_MS = 8000;

/** Test mode (e2e): scripted speech, silent TTS. Enabled with ?fake=1 once per tab. */
export const FAKE_SPEECH = (() => {
  try {
    if (new URLSearchParams(location.search).get('fake') === '1') sessionStorage.setItem('asha.fake', '1');
    return sessionStorage.getItem('asha.fake') === '1';
  } catch {
    return false;
  }
})();
