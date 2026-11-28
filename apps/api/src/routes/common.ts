import { ApiErrorSchema } from '@asha/shared';
import type { FastifyRequest } from 'fastify';
import type { Deps } from '../deps';
import { AppError, forbidden, notFound } from '../errors';

export const errors = { '4xx': ApiErrorSchema, '5xx': ApiErrorSchema } as const;

export function requireAsha(req: FastifyRequest) {
  if (req.auth?.role !== 'asha') throw forbidden('Only ASHA workers can do this');
  return req.auth.userId;
}

/** ASHAs can only reach their own beneficiaries; others look like "not found". */
export async function ownBeneficiary(deps: Deps, ashaId: string, id: string) {
  const b = await deps.repo.getBeneficiary(id);
  if (!b || b.ashaId !== ashaId) throw notFound('Beneficiary');
  return b;
}

export function ownAudioPath(userId: string, path: string | null) {
  if (path !== null && !path.startsWith(`${userId}/`)) throw new AppError(403, 'FORBIDDEN', 'Audio does not belong to you', 'audioPath');
}
