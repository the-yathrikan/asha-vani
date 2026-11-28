import { createLocalJWKSet, createRemoteJWKSet, exportJWK, generateKeyPair, jwtVerify, SignJWT, type JWTPayload, type JWTVerifyGetKey } from 'jose';
import type { Role } from '@asha/shared';
import { AppError } from './errors';

export interface AuthInfo {
  userId: string;
  role: Role;
}
export type TokenVerifier = (token: string) => Promise<AuthInfo>;

function toAuth(payload: JWTPayload): AuthInfo {
  if (typeof payload.sub !== 'string') throw new AppError(401, 'UNAUTHENTICATED', 'Token has no subject');
  const appMeta = (payload as { app_metadata?: { app_role?: unknown } }).app_metadata;
  return { userId: payload.sub, role: appMeta?.app_role === 'anm' ? 'anm' : 'asha' };
}

function verifierFor(keys: JWTVerifyGetKey, issuer: string): TokenVerifier {
  return async (token) => {
    try {
      const { payload } = await jwtVerify(token, keys, { issuer, audience: 'authenticated', clockTolerance: 30 });
      return toAuth(payload);
    } catch (e) {
      if (e instanceof AppError) throw e;
      throw new AppError(401, 'UNAUTHENTICATED', 'Invalid or expired token');
    }
  };
}

/** Supabase asymmetric JWT signing keys, fetched from JWKS and cached by jose (10 min, 30 s cooldown). */
export function supabaseVerifier(supabaseUrl: string): TokenVerifier {
  const base = supabaseUrl.replace(/\/$/, '');
  const jwks = createRemoteJWKSet(new URL(`${base}/auth/v1/.well-known/jwks.json`), { cacheMaxAge: 600_000, cooldownDuration: 30_000 });
  return verifierFor(jwks, `${base}/auth/v1`);
}

export interface LocalIssuer {
  verifier: TokenVerifier;
  issue(userId: string, role?: Role, opts?: { expiresIn?: string; issuer?: string }): Promise<string>;
}

/** Local ES256 keys with the same claims as Supabase, for development and tests. */
export async function localIssuer(issuer = 'http://localhost/auth/v1'): Promise<LocalIssuer> {
  const { publicKey, privateKey } = await generateKeyPair('ES256');
  const jwk = { ...(await exportJWK(publicKey)), kid: 'dev-1', alg: 'ES256' };
  const jwks = createLocalJWKSet({ keys: [jwk] });
  return {
    verifier: verifierFor(jwks, issuer),
    issue: (userId, role = 'asha', opts = {}) =>
      new SignJWT({ role: 'authenticated', app_metadata: { app_role: role } })
        .setProtectedHeader({ alg: 'ES256', kid: 'dev-1' })
        .setSubject(userId)
        .setIssuer(opts.issuer ?? issuer)
        .setAudience('authenticated')
        .setIssuedAt()
        .setExpirationTime(opts.expiresIn ?? '12h')
        .sign(privateKey),
  };
}
