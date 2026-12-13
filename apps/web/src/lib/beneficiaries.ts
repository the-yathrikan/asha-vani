import type { Beneficiary, CreateBeneficiaryRequest } from '@asha/shared';
import { enqueue, pendingSummary } from './store/outbox';
import { syncNow } from './sync';

/** A person she is registering now: the phone picks the id, so forms can name them before the server knows them. */
export function newBeneficiary(fields: Omit<CreateBeneficiaryRequest, 'id' | 'householdNo'>): Beneficiary {
  return { id: crypto.randomUUID(), householdNo: '', ...fields, name: fields.name.trim() };
}

/**
 * Saves the new person in the encrypted outbox (sync sends people before forms), then sends
 * it now when online. Safe offline: it waits on the phone with everything else.
 */
export async function registerBeneficiary(b: Beneficiary): Promise<void> {
  await enqueue(crypto.randomUUID(), { kind: 'beneficiary', body: { id: b.id, name: b.name, householdNo: b.householdNo, sex: b.sex, dob: b.dob } }, null);
  if (navigator.onLine) await syncNow();
}

/** True while the person is still only on the phone. */
export async function isPendingBeneficiary(id: string): Promise<boolean> {
  return (await pendingSummary()).some((p) => p.kind === 'beneficiary' && p.beneficiaryId === id);
}
