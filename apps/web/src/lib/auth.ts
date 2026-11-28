import { GoTrueClient } from '@supabase/auth-js';
import type { Lang } from '@asha/shared';
import { api, HttpError, setToken } from './api';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';

/**
 * Phone OTP login. With Supabase configured, uses Supabase Auth (Mumbai project);
 * otherwise the API's development login (fixed OTP 123456).
 */
const gotrue =
  SUPABASE_URL && SUPABASE_ANON_KEY
    ? new GoTrueClient({
        url: `${SUPABASE_URL}/auth/v1`,
        headers: { apikey: SUPABASE_ANON_KEY, authorization: `Bearer ${SUPABASE_ANON_KEY}` },
        storageKey: 'asha.auth',
        autoRefreshToken: true,
        persistSession: true,
      })
    : null;

const DEV_KEY = 'asha.devToken';

export async function restoreSession(): Promise<boolean> {
  if (gotrue) {
    const { data } = await gotrue.getSession();
    setToken(data.session?.access_token ?? null);
    gotrue.onAuthStateChange((_e, s) => setToken(s?.access_token ?? null));
    return Boolean(data.session);
  }
  const t = localStorage.getItem(DEV_KEY);
  setToken(t);
  return Boolean(t);
}

export async function sendOtp(phone: string, lang: Lang): Promise<void> {
  if (!gotrue) return;
  const { error } = await gotrue.signInWithOtp({ phone, options: { data: { lang } } });
  if (error) throw error;
}

export async function verifyOtp(phone: string, otp: string, lang: Lang): Promise<boolean> {
  if (gotrue) {
    const { data, error } = await gotrue.verifyOtp({ phone, token: otp, type: 'sms' });
    if (error || !data.session) return false;
    setToken(data.session.access_token);
    return true;
  }
  try {
    const r = await api<{ accessToken: string }>('/dev/login', { body: { phone, otp, lang } });
    localStorage.setItem(DEV_KEY, r.accessToken);
    setToken(r.accessToken);
    return true;
  } catch (e) {
    if (e instanceof HttpError && e.status === 401) return false;
    throw e;
  }
}

export async function logout() {
  if (gotrue) await gotrue.signOut();
  localStorage.removeItem(DEV_KEY);
  setToken(null);
}
