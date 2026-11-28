import type { Sex } from './schemas/common';
import type { CbacField, CbacFields, CbacScore, CbacValues, Conflict, Mention, OutOfRange, RangedField } from './schemas/cbac';
import { CBAC_FIELDS } from './schemas/cbac';

/** CBAC Part A: total > 4 means "Refer for NCD screening". */
export const CBAC_REFER_THRESHOLD = 4;
export const LOW_FIELD_CONFIDENCE = 0.75;

export function ageScore(age: number): number {
  if (age >= 60) return 3;
  if (age >= 50) return 2;
  if (age >= 40) return 1;
  return 0;
}

export function waistScore(waistCm: number, sex: Sex): number {
  const [low, high] = sex === 'male' ? [90, 100] : [80, 90];
  if (waistCm <= low) return 0;
  if (waistCm <= high) return 1;
  return 2;
}

const TOBACCO_POINTS = { never: 0, sometimes: 1, daily: 2 } as const;

/**
 * Scores whatever is known. Missing fields score 0 and are listed in `unscored`,
 * so the client can show a running score while she is still answering.
 */
export function cbacScore(v: CbacValues): CbacScore {
  const unscored: CbacField[] = [];
  const pick = <T>(field: CbacField, value: T | null, points: (x: T) => number): number => {
    if (value === null) {
      unscored.push(field);
      return 0;
    }
    return points(value);
  };
  const waistKnown = v.sex !== null ? v.waistCm : null;
  const breakdown = {
    age: pick('age', v.age, ageScore),
    tobacco: pick('tobacco', v.tobacco, (t) => TOBACCO_POINTS[t]),
    alcoholDaily: pick('alcoholDaily', v.alcoholDaily, (a) => (a ? 1 : 0)),
    waistCm: pick('waistCm', waistKnown, (w) => waistScore(w, v.sex!)),
    exercise150: pick('exercise150', v.exercise150, (e) => (e ? 0 : 1)),
    familyHistory: pick('familyHistory', v.familyHistory, (f) => (f ? 2 : 0)),
  };
  if (v.sex === null) unscored.push('sex');
  const total = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return {
    total,
    refer: total > CBAC_REFER_THRESHOLD,
    complete: unscored.length === 0,
    breakdown,
    unscored,
    symptomReferral: (v.symptoms ?? []).length > 0,
  };
}

export function valuesOf(fields: CbacFields): CbacValues {
  return {
    age: fields.age.value,
    sex: fields.sex.value,
    tobacco: fields.tobacco.value,
    alcoholDaily: fields.alcoholDaily.value,
    waistCm: fields.waistCm.value,
    exercise150: fields.exercise150.value,
    familyHistory: fields.familyHistory.value,
    symptoms: fields.symptoms.value,
  };
}

export const RANGES: Record<RangedField, { min: number; max: number }> = {
  age: { min: 30, max: 110 },
  waistCm: { min: 50, max: 150 },
};

export function inRange(field: RangedField, value: number): boolean {
  const r = RANGES[field];
  return Number.isFinite(value) && value >= r.min && value <= r.max;
}

/** Out-of-range values are rejected (value set to null) and returned so the app re-asks with the heard value. */
export function applyRangeChecks(fields: CbacFields): { fields: CbacFields; outOfRange: OutOfRange[] } {
  const outOfRange: OutOfRange[] = [];
  const next = { ...fields };
  for (const field of Object.keys(RANGES) as RangedField[]) {
    const f = fields[field];
    if (f.value !== null && !inRange(field, f.value)) {
      outOfRange.push({ field, heardValue: f.value, ...RANGES[field], sourceText: f.sourceText });
      next[field] = { value: null, sourceText: f.sourceText, confidence: 0 };
    }
  }
  return { fields: next, outOfRange };
}

/** "current" = uses tobacco, frequency not said; compatible with sometimes/daily but not never. */
function compatible(field: CbacField, a: string, b: string): boolean {
  if (a === b) return true;
  if (field === 'tobacco') return (a === 'current' && b !== 'never') || (b === 'current' && a !== 'never');
  if (field === 'age' || field === 'waistCm') return Number(a) === Number(b);
  return false;
}

/** Finds fields where she said two incompatible things. */
export function detectContradictions(mentions: readonly Mention[]): Conflict[] {
  const byField = new Map<CbacField, Mention[]>();
  for (const m of mentions) byField.set(m.field, [...(byField.get(m.field) ?? []), m]);
  const conflicts: Conflict[] = [];
  for (const field of CBAC_FIELDS) {
    const ms = byField.get(field) ?? [];
    const options: { value: string; sourceText: string }[] = [];
    for (const m of ms) {
      if (!options.some((o) => compatible(field, o.value, m.value))) options.push({ value: m.value, sourceText: m.sourceText });
    }
    if (options.length >= 2) conflicts.push({ field, options });
  }
  return conflicts;
}

/** Fields under conflict are cleared until she says which is right. */
export function clearConflicted(fields: CbacFields, conflicts: readonly Conflict[]): CbacFields {
  const next = { ...fields };
  for (const c of conflicts) next[c.field] = { value: null, sourceText: fields[c.field].sourceText, confidence: 0 } as never;
  return next;
}

export function missingFields(fields: CbacFields): CbacField[] {
  return CBAC_FIELDS.filter((f) => fields[f].value === null);
}

export function lowConfidenceFields(fields: CbacFields): CbacField[] {
  return CBAC_FIELDS.filter((f) => fields[f].value !== null && fields[f].confidence < LOW_FIELD_CONFIDENCE);
}

export function emptyCbacFields(): CbacFields {
  const empty = { value: null, sourceText: null, confidence: 0 };
  return {
    age: { ...empty }, sex: { ...empty }, tobacco: { ...empty }, alcoholDaily: { ...empty },
    waistCm: { ...empty }, exercise150: { ...empty }, familyHistory: { ...empty }, symptoms: { ...empty },
  };
}

/** Parses a mention value string back into a typed field value (used when she picks a conflict option). */
export function parseMentionValue(field: CbacField, value: string): CbacValues[CbacField] {
  switch (field) {
    case 'age':
    case 'waistCm':
      return Number(value);
    case 'tobacco':
      return value === 'current' ? null : (value as CbacValues['tobacco']);
    case 'sex':
      return value as Sex;
    case 'symptoms':
      return value === '' ? [] : (value.split(',') as CbacValues['symptoms']);
    default:
      return value === 'true';
  }
}
