import type { MemoryRepo } from './memory';

/** Demo data for development and tests. Dates are relative to "today" so newborn visits are always due. */
export const DEMO_ASHA_ID = '11111111-1111-4111-8111-111111111111';
export const DEMO_ANM_ID = '22222222-2222-4222-8222-222222222222';
export const OTHER_ASHA_ID = '33333333-3333-4333-8333-333333333333';

export const DEMO = {
  ramesh: 'b0000000-0000-4000-8000-000000000001',
  rameshPawar: 'b0000000-0000-4000-8000-000000000002',
  rakesh: 'b0000000-0000-4000-8000-000000000003',
  sunita: 'b0000000-0000-4000-8000-000000000004',
  babyOfLata: 'b0000000-0000-4000-8000-000000000005',
  otherAshas: 'b0000000-0000-4000-8000-000000000006',
};

function daysAgo(today: string, n: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - n);
  return d.toISOString().slice(0, 10);
}

export function seedDemo(repo: MemoryRepo, today: string) {
  repo.users.set(DEMO_ASHA_ID, { id: DEMO_ASHA_ID, phone: '+919800000001', name: 'Sunanda Kale', role: 'asha', lang: 'mr', anmPhone: '+919800000002' });
  repo.users.set(DEMO_ANM_ID, { id: DEMO_ANM_ID, phone: '+919800000002', name: 'ANM Shobha More', role: 'anm', lang: 'mr', anmPhone: null });
  repo.users.set(OTHER_ASHA_ID, { id: OTHER_ASHA_ID, phone: '+919800000003', name: 'Other ASHA', role: 'asha', lang: 'hi', anmPhone: null });
  const b = (id: string, name: string, householdNo: string, sex: 'male' | 'female', dob: string, ashaId = DEMO_ASHA_ID) =>
    repo.beneficiaries.set(id, { id, name, householdNo, sex, dob, ashaId });
  b(DEMO.ramesh, 'Ramesh Patil', 'H-12', 'male', '1978-03-14');
  b(DEMO.rameshPawar, 'Ramesh Pawar', 'H-31', 'male', '1969-08-02');
  b(DEMO.rakesh, 'Rakesh More', 'H-07', 'male', '1981-01-20');
  b(DEMO.sunita, 'Sunita Jadhav', 'H-19', 'female', '1972-11-05');
  // Day of life 3 today → visit day 3 is due.
  b(DEMO.babyOfLata, 'Baby of Lata Shinde', 'H-22', 'female', daysAgo(today, 2));
  b(DEMO.otherAshas, 'Ramesh Other', 'H-99', 'male', '1970-01-01', OTHER_ASHA_ID);
}
