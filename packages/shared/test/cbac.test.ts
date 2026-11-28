import { describe, expect, it } from 'vitest';
import {
  ageScore, applyRangeChecks, cbacScore, clearConflicted, detectContradictions, emptyCbacFields, inRange,
  lowConfidenceFields, missingFields, parseMentionValue, valuesOf, waistScore, type CbacValues,
} from '../src';

const v = (over: Partial<CbacValues>): CbacValues => ({
  age: 35, sex: 'male', tobacco: 'never', alcoholDaily: false, waistCm: 80, exercise150: true, familyHistory: false, symptoms: [], ...over,
});

describe('ageScore', () => {
  it.each([[29, 0], [30, 0], [39, 0], [40, 1], [49, 1], [50, 2], [59, 2], [60, 3], [95, 3]])('age %i → %i', (a, s) => {
    expect(ageScore(a)).toBe(s);
  });
});

describe('waistScore', () => {
  it.each([
    [90, 'male', 0], [90.5, 'male', 1], [91, 'male', 1], [100, 'male', 1], [101, 'male', 2],
    [80, 'female', 0], [81, 'female', 1], [90, 'female', 1], [91, 'female', 2],
  ] as const)('%d cm %s → %i', (w, sex, s) => {
    expect(waistScore(w, sex)).toBe(s);
  });
});

describe('cbacScore', () => {
  it('scores the Ramesh example as 7 and refers', () => {
    const s = cbacScore(v({ age: 48, tobacco: 'daily', alcoholDaily: false, waistCm: 92, exercise150: false, familyHistory: true }));
    expect(s.breakdown).toEqual({ age: 1, tobacco: 2, alcoholDaily: 0, waistCm: 1, exercise150: 1, familyHistory: 2 });
    expect(s.total).toBe(7);
    expect(s.refer).toBe(true);
    expect(s.complete).toBe(true);
  });
  it('lowest risk is 0', () => {
    const s = cbacScore(v({}));
    expect(s.total).toBe(0);
    expect(s.refer).toBe(false);
  });
  it('refers only above 4', () => {
    expect(cbacScore(v({ age: 60, alcoholDaily: true })).total).toBe(4);
    expect(cbacScore(v({ age: 60, alcoholDaily: true })).refer).toBe(false);
    expect(cbacScore(v({ age: 60, alcoholDaily: true, tobacco: 'sometimes' })).refer).toBe(true);
  });
  it('maximum score', () => {
    expect(cbacScore(v({ age: 70, tobacco: 'daily', alcoholDaily: true, waistCm: 120, exercise150: false, familyHistory: true })).total).toBe(11);
  });
  it('lists missing fields as unscored and is incomplete', () => {
    const s = cbacScore({ age: null, sex: null, tobacco: null, alcoholDaily: null, waistCm: 95, exercise150: null, familyHistory: null, symptoms: null });
    expect(s.total).toBe(0);
    expect(s.complete).toBe(false);
    expect(s.unscored).toEqual(['age', 'tobacco', 'alcoholDaily', 'waistCm', 'exercise150', 'familyHistory', 'sex']);
    expect(s.symptomReferral).toBe(false);
  });
  it('flags symptom referral', () => {
    expect(cbacScore(v({ symptoms: ['cough2w'] })).symptomReferral).toBe(true);
  });
});

describe('ranges', () => {
  it('accepts edges and rejects outside', () => {
    expect(inRange('waistCm', 50)).toBe(true);
    expect(inRange('waistCm', 150)).toBe(true);
    expect(inRange('waistCm', 49)).toBe(false);
    expect(inRange('waistCm', 151)).toBe(false);
    expect(inRange('age', 30)).toBe(true);
    expect(inRange('age', 110)).toBe(true);
    expect(inRange('age', 29)).toBe(false);
    expect(inRange('age', 111)).toBe(false);
    expect(inRange('age', Number.NaN)).toBe(false);
  });
  it('rejects out-of-range values and reports the heard value', () => {
    const f = emptyCbacFields();
    f.waistCm = { value: 920, sourceText: 'waist 920', confidence: 0.9 };
    f.age = { value: 48, sourceText: 'age 48', confidence: 0.9 };
    const r = applyRangeChecks(f);
    expect(r.fields.waistCm.value).toBeNull();
    expect(r.fields.age.value).toBe(48);
    expect(r.outOfRange).toEqual([{ field: 'waistCm', heardValue: 920, min: 50, max: 150, sourceText: 'waist 920' }]);
  });
});

describe('contradictions', () => {
  it('finds never vs current tobacco', () => {
    const c = detectContradictions([
      { field: 'tobacco', value: 'never', sourceText: 'never smoked' },
      { field: 'tobacco', value: 'current', sourceText: 'smokes bidi' },
    ]);
    expect(c).toEqual([{ field: 'tobacco', options: [{ value: 'never', sourceText: 'never smoked' }, { value: 'current', sourceText: 'smokes bidi' }] }]);
  });
  it('treats current as compatible with daily/sometimes (either order)', () => {
    expect(detectContradictions([
      { field: 'tobacco', value: 'current', sourceText: 'smokes' },
      { field: 'tobacco', value: 'daily', sourceText: 'daily' },
    ])).toEqual([]);
    expect(detectContradictions([
      { field: 'tobacco', value: 'sometimes', sourceText: 'a' },
      { field: 'tobacco', value: 'current', sourceText: 'b' },
    ])).toEqual([]);
    expect(detectContradictions([
      { field: 'tobacco', value: 'sometimes', sourceText: 'a' },
      { field: 'tobacco', value: 'daily', sourceText: 'b' },
    ])).toHaveLength(1);
  });
  it('compares numbers numerically and booleans exactly', () => {
    expect(detectContradictions([
      { field: 'age', value: '48', sourceText: 'a' },
      { field: 'age', value: '48.0', sourceText: 'b' },
      { field: 'alcoholDaily', value: 'true', sourceText: 'drinks daily' },
      { field: 'alcoholDaily', value: 'true', sourceText: 'daily' },
    ])).toEqual([]);
    expect(detectContradictions([
      { field: 'waistCm', value: '92', sourceText: 'a' },
      { field: 'waistCm', value: '94', sourceText: 'b' },
      { field: 'alcoholDaily', value: 'false', sourceText: 'no' },
      { field: 'alcoholDaily', value: 'true', sourceText: 'yes' },
    ]).map((c) => c.field)).toEqual(['alcoholDaily', 'waistCm']);
  });
  it('clears conflicted fields', () => {
    const f = emptyCbacFields();
    f.tobacco = { value: 'daily', sourceText: 's', confidence: 0.9 };
    const out = clearConflicted(f, [{ field: 'tobacco', options: [{ value: 'never', sourceText: 'a' }, { value: 'daily', sourceText: 'b' }] }]);
    expect(out.tobacco).toEqual({ value: null, sourceText: 's', confidence: 0 });
  });
});

describe('field helpers', () => {
  it('missing and low-confidence fields', () => {
    const f = emptyCbacFields();
    f.age = { value: 48, sourceText: 'a', confidence: 0.7 };
    f.waistCm = { value: 92, sourceText: 'w', confidence: 0.9 };
    expect(missingFields(f)).toEqual(['sex', 'tobacco', 'alcoholDaily', 'exercise150', 'familyHistory', 'symptoms']);
    expect(lowConfidenceFields(f)).toEqual(['age']);
    expect(valuesOf(f).age).toBe(48);
  });
  it('parses mention values', () => {
    expect(parseMentionValue('age', '48')).toBe(48);
    expect(parseMentionValue('waistCm', '92.5')).toBe(92.5);
    expect(parseMentionValue('tobacco', 'current')).toBeNull();
    expect(parseMentionValue('tobacco', 'never')).toBe('never');
    expect(parseMentionValue('sex', 'female')).toBe('female');
    expect(parseMentionValue('symptoms', '')).toEqual([]);
    expect(parseMentionValue('symptoms', 'fever,cough2w')).toEqual(['fever', 'cough2w']);
    expect(parseMentionValue('alcoholDaily', 'true')).toBe(true);
    expect(parseMentionValue('familyHistory', 'false')).toBe(false);
  });
});
