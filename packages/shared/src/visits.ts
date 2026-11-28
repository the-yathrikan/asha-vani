import type { VisitDay } from './schemas/newborn';
import { VISIT_DAYS } from './schemas/newborn';

const DAY_MS = 86_400_000;

function utcDay(isoDate: string): number {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, m - 1, d) / DAY_MS;
}

/** Day of life, where the day of birth is day 1 (HBNC convention). */
export function dayOfLife(dob: string, today: string): number {
  return utcDay(today) - utcDay(dob) + 1;
}

export function isVisitDay(day: number): day is VisitDay {
  return (VISIT_DAYS as readonly number[]).includes(day);
}

/** The visit to record today: today's scheduled day, else the latest one already due (a late visit). */
export function currentVisitDay(dob: string, today: string): VisitDay | null {
  const d = dayOfLife(dob, today);
  const due = VISIT_DAYS.filter((v) => v <= d);
  return due.length ? due[due.length - 1]! : null;
}

export function visitDueToday(dob: string, today: string): VisitDay | null {
  const d = dayOfLife(dob, today);
  return isVisitDay(d) ? d : null;
}

export function ageInYears(dob: string, today: string): number {
  const [by, bm, bd] = dob.split('-').map(Number) as [number, number, number];
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number];
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0);
}

/** CBAC is repeated yearly for everyone 30+. */
export function cbacDue(dob: string, today: string, lastCbacDate: string | null): boolean {
  if (ageInYears(dob, today) < 30) return false;
  return lastCbacDate === null || utcDay(today) - utcDay(lastCbacDate) >= 365;
}

/** Date in India (IST) as YYYY-MM-DD, which is what "today" means for her. */
export function indiaToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 330 * 60_000).toISOString().slice(0, 10);
}
