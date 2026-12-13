import { describe, expect, it } from 'vitest';
import {
  assembleCbacExtraction, assembleNewbornExtraction, cbacScoreLines, cbacTrace, emptyCbacFields, newbornTrace, ruleExtractCbac, ruleExtractNewborn,
  TRACE_RULE_LABELS, type CbacFields, type CbacValues, type DetectedDanger,
} from '../src';

const fv = <T>(value: T, confidence = 0.9, sourceText: string | null = 'said') => ({ value, sourceText, confidence });

describe('cbacTrace', () => {
  const fields: CbacFields = {
    ...emptyCbacFields(),
    age: fv(45),
    waistCm: fv(300, 0.8, '300 cm'),
    sex: fv('male' as const, 1, null),
    tobacco: fv('daily' as const, 0.6, 'bidi daily'),
    alcoholDaily: fv(false),
    exercise150: fv(true, 0.5),
  };
  const conflicts = [{ field: 'exercise150' as const, options: [{ value: 'true', sourceText: 'walks' }, { value: 'false', sourceText: 'no walk' }] }];
  const outOfRange = [{ field: 'waistCm' as const, heardValue: 300, min: 50, max: 150, sourceText: '300 cm' }];

  it('names the check that decided each field, in screen order, skipping fields never heard', () => {
    const t = cbacTrace(fields, conflicts, outOfRange, 'rules', ['sex']);
    expect(t.map((e) => [e.field, e.rule])).toEqual([
      ['age', 'range-ok'], ['sex', 'prefilled'], ['tobacco', 'low-confidence'], ['alcoholDaily', 'phrase-list'],
      ['waistCm', 'out-of-range'], ['exercise150', 'contradiction'],
    ]);
    expect(t.find((e) => e.field === 'tobacco')).toEqual({ field: 'tobacco', rule: 'low-confidence', confidence: 0.6, sourceText: 'bidi daily' });
  });

  it('says "LLM match" when an LLM extracted it; nothing is prefilled by default', () => {
    const t = cbacTrace(fields, [], [], 'llm');
    expect(t.find((e) => e.field === 'alcoholDaily')!.rule).toBe('llm');
    expect(t.find((e) => e.field === 'sex')!.rule).toBe('llm');
    expect(TRACE_RULE_LABELS[t.find((e) => e.field === 'sex')!.rule]).toBe('LLM match');
  });
});

describe('newbornTrace', () => {
  const d = (sign: DetectedDanger['sign'], source: DetectedDanger['source'], certainty: DetectedDanger['certainty'] = 'matched'): DetectedDanger =>
    ({ sign, sourceText: 'x', certainty, needsConfirmation: certainty !== 'matched', source });

  it('with the rules engine every sign is a phrase-list match, at the extractor\'s confidence', () => {
    expect(newbornTrace([d('cold', 'both')], [{ sign: 'cold', sourceText: 'x', confidence: 0.9 }], 'rules')).toEqual([{ sign: 'cold', rule: 'phrase-list', confidence: 0.9 }]);
  });

  it('with an LLM: phrase only, LLM only, or both; phrase-only confidence is exact 0.9 / fuzzy 0.6', () => {
    const t = newbornTrace(
      [d('cold', 'phrase'), d('fever', 'phrase', 'uncertain'), d('jaundice', 'llm', 'uncertain'), d('convulsions', 'both')],
      [{ sign: 'jaundice', sourceText: 'x', confidence: 0.55 }, { sign: 'convulsions', sourceText: 'x', confidence: 0.95 }],
      'llm',
    );
    expect(t).toEqual([
      { sign: 'cold', rule: 'phrase-list', confidence: 0.9 },
      { sign: 'fever', rule: 'phrase-list', confidence: 0.6 },
      { sign: 'jaundice', rule: 'llm', confidence: 0.55 },
      { sign: 'convulsions', rule: 'phrase-list+llm', confidence: 0.95 },
    ]);
  });
});

describe('cbacScoreLines', () => {
  const none: CbacValues = { age: null, sex: null, tobacco: null, alcoholDaily: null, waistCm: null, exercise150: null, familyHistory: null, symptoms: null };

  it('nothing known: every line unscored', () => {
    expect(cbacScoreLines(none).map((l) => [l.label, l.points])).toEqual([
      ['Age', null], ['Tobacco', null], ['Alcohol daily', null], ['Waist', null], ['Exercise 150+ min/week', null], ['Family history', null],
    ]);
  });

  it('a full form, line by line, adding up to the CBAC total', () => {
    const v: CbacValues = { age: 45, sex: 'male', tobacco: 'daily', alcoholDaily: true, waistCm: 95, exercise150: false, familyHistory: true, symptoms: [] };
    const lines = cbacScoreLines(v);
    expect(lines.map((l) => `${l.label}: +${l.points}`)).toEqual([
      'Age 40–49: +1', 'Tobacco daily: +2', 'Alcohol daily: +1', 'Waist 95 cm (male: 91–100 cm): +1', 'Exercise under 150 min/week: +1', 'Family history: +2',
    ]);
    expect(lines.reduce((a, l) => a + l.points!, 0)).toBe(8);
  });

  it('age bands, waist bands for men and women, and the "no" wording', () => {
    const v = (o: Partial<CbacValues>) => cbacScoreLines({ ...none, ...o });
    expect([30, 55, 70].map((age) => v({ age })[0]!.label)).toEqual(['Age under 40', 'Age 50–59', 'Age 60+']);
    expect(v({ waistCm: 85, sex: 'male' })[3]).toEqual({ field: 'waistCm', label: 'Waist 85 cm (male: up to 90 cm)', points: 0 });
    expect(v({ waistCm: 105, sex: 'male' })[3]!.label).toBe('Waist 105 cm (male: over 100 cm)');
    expect(v({ waistCm: 85, sex: 'female' })[3]).toEqual({ field: 'waistCm', label: 'Waist 85 cm (female: 81–90 cm)', points: 1 });
    expect(v({ waistCm: 85 })[3]).toEqual({ field: 'waistCm', label: 'Waist', points: null });
    const no = v({ alcoholDaily: false, exercise150: true, familyHistory: false });
    expect([no[2], no[4], no[5]].map((l) => `${l!.label}: ${l!.points}`)).toEqual(['No daily alcohol: 0', 'Exercise 150+ min/week: 0', 'No family history: 0']);
  });
});

describe('assemble adds the trace', () => {
  const t = 'Ramesh, age 45, waist 95 cm, smokes bidi daily.';
  it('CBAC: sex taken from her list is "prefilled"; the engine decides LLM vs phrase list', () => {
    const r = assembleCbacExtraction(ruleExtractCbac(t, 'en'), { transcript: t, lang: 'mr', mode: 'initial', sex: 'male' });
    expect(r.trace!.find((e) => e.field === 'sex')!.rule).toBe('prefilled');
    expect(r.trace!.find((e) => e.field === 'tobacco')!.rule).toBe('phrase-list');
    const llm = assembleCbacExtraction(ruleExtractCbac(t, 'en'), { transcript: t, lang: 'mr', mode: 'initial', engine: 'llm' });
    expect(llm.trace!.find((e) => e.field === 'tobacco')!.rule).toBe('llm');
    expect(llm.trace!.some((e) => e.field === 'sex')).toBe(false);
  });

  it('newborn: one entry per danger sign', () => {
    const n = 'Baby is not feeding and feels cold.';
    const out = ruleExtractNewborn(n, 'en');
    expect(assembleNewbornExtraction(out, { transcript: n, lang: 'mr' }).trace!.map((e) => e.rule)).toEqual(out.dangerSigns.map(() => 'phrase-list'));
    expect(assembleNewbornExtraction(out, { transcript: n, lang: 'mr', engine: 'llm' }).trace!.every((e) => e.rule === 'phrase-list+llm')).toBe(true);
  });
});
