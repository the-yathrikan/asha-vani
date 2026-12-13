import { describe, expect, it } from 'vitest';
import {
  answerKindFor, applyCbacAnswer, applyRangeChecks, cbacQuestions, clearConflicted, detectContradictions, mergeCorrection,
  nextCbacQuestion, ruleExtractCbac, withEdits, type CbacDraft, type CbacQuestion,
} from '../src';

const AT = '2026-11-28T10:00:00+05:30';

function draftFrom(text: string, sex: 'male' | 'female' | null = 'male'): CbacDraft {
  const o = ruleExtractCbac(text, 'en');
  if (sex) o.fields.sex = { value: sex, sourceText: 'beneficiary record', confidence: 1 };
  const conflicts = detectContradictions(o.mentions);
  const ranged = applyRangeChecks(clearConflicted(o.fields, conflicts));
  return { fields: withEdits(ranged.fields), conflicts, outOfRange: ranged.outOfRange };
}

describe('question queue', () => {
  it('Ramesh example asks alcohol then exercise (forced re-ask), then nothing', () => {
    let d = draftFrom('Ramesh, age 48, smokes bidi daily, waist 92 cm, no cough or fever, mother had diabetes.');
    const q1 = nextCbacQuestion(d)!;
    expect(q1).toEqual({ kind: 'missing', field: 'alcoholDaily' });
    expect(answerKindFor(q1)).toBe('yesno');
    d = applyCbacAnswer(d, q1, { kind: 'no' }, 'voice', AT, 'नाही');
    expect(d.fields.alcoholDaily).toMatchObject({ value: false, confidence: 1, sourceText: 'नाही' });
    expect(d.fields.alcoholDaily.edits).toEqual([{ from: null, to: false, at: AT, via: 'voice' }]);
    const q2 = nextCbacQuestion(d)!;
    expect(q2).toEqual({ kind: 'missing', field: 'exercise150' });
    d = applyCbacAnswer(d, q2, { kind: 'no' }, 'tap', AT);
    expect(nextCbacQuestion(d)).toBeNull();
  });

  it('orders conflict, out-of-range, low-confidence, missing', () => {
    const d = draftFrom('never smoked, smokes bidi, waist 920 cm, walks daily, age 48', null);
    const qs = cbacQuestions(d);
    expect(qs.map((q) => `${q.kind}:${q.field}`)).toEqual([
      'conflict:tobacco', 'outOfRange:waistCm', 'confirmValue:exercise150',
      'missing:sex', 'missing:alcoholDaily', 'missing:familyHistory', 'missing:symptoms',
    ]);
  });

  it('skips an out-of-range entry whose field is already in conflict', () => {
    const d = draftFrom('waist 92 cm, waist 940 cm, age 48');
    d.outOfRange = [{ field: 'waistCm', heardValue: 940, min: 50, max: 150, sourceText: null }];
    expect(cbacQuestions(d).filter((q) => q.field === 'waistCm').map((q) => q.kind)).toEqual(['conflict']);
  });

  it('resolves a conflict by option; "current" leads to a frequency question', () => {
    const d = draftFrom('never smoked, smokes bidi, age 48');
    const q = nextCbacQuestion(d)!;
    expect(answerKindFor(q)).toBe('option');
    expect(applyCbacAnswer(d, q, { kind: 'yes' }, 'tap', AT)).toBe(d);
    expect(applyCbacAnswer(d, q, { kind: 'option', index: 5 }, 'tap', AT)).toBe(d);
    const picked = applyCbacAnswer(d, q, { kind: 'option', index: 1 }, 'tap', AT);
    expect(picked.conflicts).toEqual([]);
    expect(picked.fields.tobacco.value).toBeNull();
    const q2 = nextCbacQuestion(picked)!;
    expect(q2).toEqual({ kind: 'missing', field: 'tobacco' });
    expect(answerKindFor(q2)).toBe('tobacco');
    expect(applyCbacAnswer(picked, q2, { kind: 'value', value: 'weekly' as never }, 'voice', AT)).toBe(picked);
    expect(applyCbacAnswer(picked, q2, { kind: 'yes' }, 'voice', AT)).toBe(picked);
    expect(applyCbacAnswer(picked, q2, { kind: 'value', value: 'daily' }, 'voice', AT).fields.tobacco.value).toBe('daily');
  });

  it('out-of-range re-ask accepts a valid number, keeps re-asking an invalid one', () => {
    const d = draftFrom('waist 920 cm, age 48');
    const q = nextCbacQuestion(d)!;
    expect(q).toEqual({ kind: 'outOfRange', field: 'waistCm', heardValue: 920 });
    expect(answerKindFor(q)).toBe('number');
    expect(applyCbacAnswer(d, q, { kind: 'yes' }, 'voice', AT)).toBe(d);
    const again = applyCbacAnswer(d, q, { kind: 'value', value: 9 }, 'voice', AT, '9');
    expect(nextCbacQuestion(again)).toEqual({ kind: 'outOfRange', field: 'waistCm', heardValue: 9 });
    const ok = applyCbacAnswer(d, q, { kind: 'value', value: 92 }, 'voice', AT, '92');
    expect(ok.fields.waistCm.value).toBe(92);
    expect(ok.outOfRange).toEqual([]);
  });

  it('confirm value: yes keeps it, no clears and re-asks; other answers ignored', () => {
    const d = draftFrom('age 48, walks daily');
    const q = cbacQuestions(d).find((x) => x.kind === 'confirmValue')!;
    expect(answerKindFor(q)).toBe('yesno');
    expect(applyCbacAnswer(d, q, { kind: 'yes' }, 'voice', AT).fields.exercise150).toMatchObject({ value: true, confidence: 1 });
    const no = applyCbacAnswer(d, q, { kind: 'no' }, 'voice', AT);
    expect(no.fields.exercise150).toMatchObject({ value: null, confidence: 0 });
    expect(cbacQuestions(no)).toContainEqual({ kind: 'missing', field: 'exercise150' });
    expect(applyCbacAnswer(d, q, { kind: 'option', index: 0 }, 'voice', AT)).toBe(d);
  });

  it('missing number, sex and symptoms answers', () => {
    const d = draftFrom('hello', null);
    const age: CbacQuestion = { kind: 'missing', field: 'age' };
    expect(answerKindFor(age)).toBe('number');
    expect(applyCbacAnswer(d, age, { kind: 'value', value: 'male' }, 'voice', AT)).toBe(d);
    expect(applyCbacAnswer(d, age, { kind: 'no' }, 'voice', AT)).toBe(d);
    expect(applyCbacAnswer(d, age, { kind: 'value', value: 52 }, 'voice', AT).fields.age.value).toBe(52);
    expect(applyCbacAnswer(d, age, { kind: 'value', value: 12 }, 'voice', AT).outOfRange[0]?.heardValue).toBe(12);
    expect(answerKindFor({ kind: 'missing', field: 'waistCm' })).toBe('number');
    const sex: CbacQuestion = { kind: 'missing', field: 'sex' };
    expect(answerKindFor(sex)).toBe('sex');
    expect(applyCbacAnswer(d, sex, { kind: 'value', value: 'female' }, 'tap', AT).fields.sex.value).toBe('female');
    expect(applyCbacAnswer(d, sex, { kind: 'value', value: 5 }, 'tap', AT)).toBe(d);
    const sym: CbacQuestion = { kind: 'missing', field: 'symptoms' };
    expect(answerKindFor(sym)).toBe('symptoms');
    expect(applyCbacAnswer(d, sym, { kind: 'no' }, 'voice', AT).fields.symptoms.value).toEqual([]);
    expect(applyCbacAnswer(d, sym, { kind: 'value', value: ['fever'] }, 'tap', AT).fields.symptoms.value).toEqual(['fever']);
    expect(applyCbacAnswer(d, sym, { kind: 'yes' }, 'voice', AT)).toBe(d);
    expect(applyCbacAnswer(d, { kind: 'missing', field: 'familyHistory' }, { kind: 'value', value: 3 }, 'voice', AT)).toBe(d);
  });
});

describe('mergeCorrection', () => {
  it('updates only the corrected field and records the edit', () => {
    const d = draftFrom('Ramesh, age 48, smokes bidi daily, waist 92 cm');
    const corr = ruleExtractCbac('waist is 94', 'en', { correction: true });
    const { fields, changed } = mergeCorrection(d.fields, corr.fields, AT);
    expect(changed).toEqual(['waistCm']);
    expect(fields.waistCm.value).toBe(94);
    expect(fields.waistCm.edits).toEqual([{ from: 92, to: 94, at: AT, via: 'voice' }]);
    expect(fields.age).toBe(d.fields.age);
    expect(mergeCorrection(d.fields, ruleExtractCbac('waist 92', 'en').fields, AT).changed).toEqual([]);
  });
});

describe('parseYesNoAnswer: answers as people give them', () => {
  it('the question\'s own verb back is a yes; the verb negated is a no; her name is not an echo', async () => {
    const { askField, parseYesNoAnswer } = await import('../src');
    const q = (lang: 'mr' | 'hi' | 'ml') => { const s = askField(lang, 'alcoholDaily', 'Rakesh'); return `${s.text} ${s.gloss}`; };
    expect(parseYesNoAnswer('കഴിക്കും', q('ml'), ['Rakesh'])).toBe('yes');
    expect(parseYesNoAnswer('ദിവസവും കഴിക്കും', q('ml'), ['Rakesh'])).toBe('yes');
    expect(parseYesNoAnswer('കഴിക്കില്ല', q('ml'), ['Rakesh'])).toBe('no');
    expect(parseYesNoAnswer('पितात', q('mr'), ['Rakesh'])).toBe('yes');
    expect(parseYesNoAnswer('पीत नाही', q('mr'), ['Rakesh'])).toBe('no');
    expect(parseYesNoAnswer('he drinks', q('hi'), ['Rakesh'])).toBe('yes');
    expect(parseYesNoAnswer('he never drinks', q('hi'), ['Rakesh'])).toBe('no');
    expect(parseYesNoAnswer('कधीच पीत', q('mr'), ['Rakesh'])).toBe('no');
    expect(parseYesNoAnswer('जरूर', q('hi'))).toBe('yes');
    expect(parseYesNoAnswer('ഉണ്ട്', q('ml'))).toBe('yes');
    expect(parseYesNoAnswer('Rakesh', q('ml'), ['Rakesh'])).toBeNull();
    expect(parseYesNoAnswer('हो, नाही', q('mr'))).toBeNull();
    expect(parseYesNoAnswer('नक्की, नाही', q('mr'))).toBeNull();
    expect(parseYesNoAnswer('something else', q('ml'))).toBeNull();
  });
});
