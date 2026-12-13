import { describe, expect, it } from 'vitest';
import { CbacLlmOutputSchema, detectContradictions, heardFields, ruleExtractCbac } from '../src';

const RAMESH = 'Ramesh, age 48, smokes bidi daily, waist 92 cm, no cough or fever, mother had diabetes.';

describe('ruleExtractCbac', () => {
  it('extracts the Ramesh example', () => {
    const o = ruleExtractCbac(RAMESH, 'en');
    expect(CbacLlmOutputSchema.parse(o)).toEqual(o);
    expect(o.name.value).toBe('Ramesh');
    expect(o.fields.age).toEqual({ value: 48, sourceText: 'age 48', confidence: 0.9 });
    expect(o.fields.tobacco.value).toBe('daily');
    expect(o.fields.waistCm.value).toBe(92);
    expect(o.fields.familyHistory.value).toBe(true);
    expect(o.fields.symptoms.value).toEqual([]);
    expect(o.fields.alcoholDaily.value).toBeNull();
    expect(o.fields.exercise150.value).toBeNull();
    expect(o.fields.sex.value).toBeNull();
  });

  it('handles Marathi with Devanagari digits', () => {
    const o = ruleExtractCbac('रमेश, वय ४८ वर्षे, रोज बिडी ओढतो, कंबर ९२ सेमी, दारू पीत नाही, आईला मधुमेह आहे, खोकला नाही', 'mr');
    expect(o.name.value).toBe('रमेश');
    expect(o.fields.age.value).toBe(48);
    expect(o.fields.waistCm.value).toBe(92);
    expect(o.fields.tobacco.value).toBe('daily');
    expect(o.fields.alcoholDaily.value).toBe(false);
    expect(o.fields.familyHistory.value).toBe(true);
    expect(o.fields.symptoms.value).toEqual([]);
  });

  it('handles Hindi and Malayalam phrasing', () => {
    const hi = ruleExtractCbac('सुनीता, उम्र 52, कभी कभी गुटखा, कमर 85, रोज़ शराब पीती है, महिला, बुखार है', 'hi');
    expect(hi.fields.age.value).toBe(52);
    expect(hi.fields.tobacco.value).toBe('sometimes');
    expect(hi.fields.waistCm.value).toBe(85);
    expect(hi.fields.alcoholDaily.value).toBe(true);
    expect(hi.fields.sex.value).toBe('female');
    expect(hi.fields.symptoms.value).toEqual(['fever']);
    const ml = ruleExtractCbac('രാജൻ, പ്രായം 61, പുകവലി ഇല്ല, ദിവസവും നടക്കും, പുരുഷൻ', 'ml');
    expect(ml.fields.age.value).toBe(61);
    expect(ml.fields.tobacco.value).toBe('never');
    expect(ml.fields.exercise150).toMatchObject({ value: true, confidence: 0.7 });
    expect(ml.fields.sex.value).toBe('male');
  });

  it('records "current" tobacco without a value and finds the contradiction', () => {
    const o = ruleExtractCbac('Never smoked. Smokes bidi.', 'en');
    expect(o.fields.tobacco.value).toBe('never');
    expect(detectContradictions(o.mentions)).toHaveLength(1);
    expect(ruleExtractCbac('he smokes bidi', 'en').fields.tobacco.value).toBeNull();
  });

  it('alcohol without frequency is left missing; sometimes is not daily', () => {
    expect(ruleExtractCbac('drinks alcohol', 'en').fields.alcoholDaily.value).toBeNull();
    expect(ruleExtractCbac('drinks alcohol sometimes', 'en').fields.alcoholDaily.value).toBe(false);
  });

  it('exercise negated, years-only age, cm-only waist, family history negated', () => {
    const o = ruleExtractCbac('no exercise, 45 years, 88 cm, father has no BP', 'en');
    expect(o.fields.exercise150).toMatchObject({ value: false, confidence: 0.85 });
    expect(o.fields.age.value).toBe(45);
    expect(o.fields.waistCm.value).toBe(88);
    expect(o.fields.familyHistory.value).toBe(false);
  });

  it('collects positive symptoms across clauses', () => {
    const o = ruleExtractCbac('cough for a month, night sweats', 'en');
    expect(o.fields.symptoms.value).toEqual(['cough2w', 'nightSweats']);
    expect(o.fields.symptoms.sourceText).toBe('cough for a month, night sweats');
  });

  it('ignores a years clause with no number, and a waist word without a number', () => {
    const o = ruleExtractCbac('many years ago, waist is fine', 'en');
    expect(o.fields.age.value).toBeNull();
    expect(o.fields.waistCm.value).toBeNull();
  });

  it('name detection: leading words before "age", none, and correction mode', () => {
    expect(ruleExtractCbac('Ramesh Patil age 48', 'en').name.value).toBe('Ramesh Patil');
    expect(ruleExtractCbac('age 48', 'en').name.value).toBeNull();
    expect(ruleExtractCbac('', 'en').name.value).toBeNull();
    const c = ruleExtractCbac('waist is 94', 'en', { correction: true });
    expect(c.name.value).toBeNull();
    expect(c.fields.waistCm.value).toBe(94);
    expect(ruleExtractCbac('no', 'en').name.value).toBeNull();
  });

  it('name detection skips openers like "ok" / "ഓക്കെ" / "हां ठीक है" — never a name by themselves', () => {
    expect(ruleExtractCbac('ഓക്കെ', 'ml').name.value).toBeNull();
    expect(ruleExtractCbac('Okay.', 'en').name.value).toBeNull();
    expect(ruleExtractCbac('okay, Ramesh, age 48', 'en').name.value).toBe('Ramesh');
    expect(ruleExtractCbac('ok Ramesh Patil age 48', 'en').name.value).toBe('Ramesh Patil');
    expect(ruleExtractCbac('हां ठीक है, रमेश पाटील, वय चाळीस', 'mr').name.value).toBe('रमेश पाटील');
    expect(ruleExtractCbac('ഓക്കെ, രമേശ്, പ്രായം 48', 'ml').name.value).toBe('രമേശ്');
  });
});

describe('heardFields', () => {
  it('ticks chips while speaking', () => {
    expect(heardFields('Ramesh, age 48, smokes bidi')).toEqual(['age', 'tobacco']);
    expect(heardFields(RAMESH).sort()).toEqual(['age', 'familyHistory', 'symptoms', 'tobacco', 'waistCm']);
  });
});

describe('isCorrectionRequest', () => {
  it('a bare "correction" / "no" asks what to change; a real correction or anything else does not', async () => {
    const { isCorrectionRequest } = await import('../src');
    for (const t of ['തിരുത്തൽ', 'തിരുത്തണം', 'दुरुस्ती', 'बदल करायचा आहे', 'सुधार', 'correction', 'something is wrong', 'नाही', 'ഇല്ല'])
      expect(isCorrectionRequest(t), t).toBe(true);
    for (const t of ['waist is 94', 'कंबर ९४', 'no, he does not smoke', 'ശരി', 'hello'])
      expect(isCorrectionRequest(t), t).toBe(false);
  });
});
