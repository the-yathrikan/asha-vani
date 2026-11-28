import { describe, expect, it } from 'vitest';
import { assembleCbacExtraction, assembleNewbornExtraction, emptyCbacFields, ruleExtractCbac, ruleExtractNewborn } from '../src';

const RAMESH = 'Ramesh, age 48, smokes bidi daily, waist 92 cm, no cough or fever, mother had diabetes.';

describe('assembleCbacExtraction', () => {
  it('initial: prefills sex, finds missing fields and scores', () => {
    const r = assembleCbacExtraction(ruleExtractCbac(RAMESH, 'en'), { transcript: RAMESH, lang: 'mr', mode: 'initial', sex: 'male' });
    expect(r.fields.sex).toEqual({ value: 'male', sourceText: null, confidence: 1 });
    expect(r.missing).toEqual(['alcoholDaily', 'exercise150']);
    expect(r.score.total).toBe(6);
    expect(r.changed).toEqual([]);
  });
  it('does not overwrite a spoken sex with the record', () => {
    const t = 'Sunita, female, age 50';
    expect(assembleCbacExtraction(ruleExtractCbac(t, 'en'), { transcript: t, lang: 'mr', mode: 'initial', sex: 'male' }).fields.sex.value).toBe('female');
  });
  it('correction: only changed fields, conflicts limited to them, no name', () => {
    const base = assembleCbacExtraction(ruleExtractCbac(RAMESH, 'en'), { transcript: RAMESH, lang: 'mr', mode: 'initial' });
    const t = 'waist is 94';
    const r = assembleCbacExtraction(ruleExtractCbac(t, 'en', { correction: true }), { transcript: t, lang: 'mr', mode: 'correction', currentForm: base.fields });
    expect(r.changed).toEqual(['waistCm']);
    expect(r.fields.waistCm.value).toBe(94);
    expect(r.fields.age).toEqual(base.fields.age);
    expect(r.name.value).toBeNull();
    const out = ruleExtractCbac('never smoked, smokes bidi', 'en', { correction: true });
    out.mentions.push({ field: 'age', value: '40', sourceText: 'a' }, { field: 'age', value: '41', sourceText: 'b' });
    const noForm = assembleCbacExtraction(out, { transcript: 'x', lang: 'mr', mode: 'correction' });
    expect(noForm.conflicts.map((c) => c.field)).toEqual(['tobacco']);
  });
});

describe('assembleNewbornExtraction', () => {
  it('merges phrase list and extractor output', () => {
    const t = 'बाळाचे पाय थंड लागतात, नीट दूध ओढत नाही';
    const out = ruleExtractNewborn(t, 'mr');
    const r = assembleNewbornExtraction({ ...out, mentionedChecks: [...out.mentionedChecks, 'cord'], note: ' ' }, { transcript: t, lang: 'mr' });
    expect(r.dangerSigns.map((d) => d.sign)).toEqual(['notFeeding', 'cold']);
    expect(r.unmentionedChecks).toEqual(['breathing']);
    expect(r.note).toBe(t);
    expect(assembleNewbornExtraction(out, { transcript: t, lang: 'mr' }).note).toBe(t);
  });
});
