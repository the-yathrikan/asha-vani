import { cbacDue, visitDueToday, type DueItem } from '@asha/shared';
import type { Repo } from '../repo/types';

export async function dueToday(repo: Repo, ashaId: string, today: string): Promise<DueItem[]> {
  const [people, lastCbac, visits] = await Promise.all([repo.listBeneficiaries(ashaId), repo.lastCbacDates(ashaId), repo.visitsDone(ashaId)]);
  const items: DueItem[] = [];
  for (const { ashaId: _a, ...b } of people) {
    const day = visitDueToday(b.dob, today);
    if (day !== null) {
      const done = visits.some((v) => v.beneficiaryId === b.id && v.visitDay === day);
      items.push({ beneficiary: b, kind: 'newborn', visitDay: day, status: done ? 'submitted' : 'due' });
      continue;
    }
    const last = lastCbac.get(b.id) ?? null;
    if (last === today) items.push({ beneficiary: b, kind: 'cbac', visitDay: null, status: 'submitted' });
    else if (cbacDue(b.dob, today, last)) items.push({ beneficiary: b, kind: 'cbac', visitDay: null, status: 'due' });
  }
  return items.sort((a, b) => Number(a.kind === 'cbac') - Number(b.kind === 'cbac') || a.beneficiary.name.localeCompare(b.beneficiary.name));
}
