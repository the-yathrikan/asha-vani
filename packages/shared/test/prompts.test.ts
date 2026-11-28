import { describe, expect, it } from 'vitest';
import {
  askField, CBAC_FIELDS, cbacScore, confirmValuePrompt, DANGER_LABELS, DANGER_SIGNS, FIELD_LABELS, formatValue, LANGS, message,
  outOfRangePrompt, readBackCbac, readBackNewborn, switchLangPrompt, word, type CbacValues, type MessageKey,
} from '../src';

const keys: MessageKey[] = ['noise', 'refer', 'sayCorrect', 'submitted', 'savedOffline', 'anmAlerted', 'timeout', 'speakNow'];

describe('prompts', () => {
  it('every prompt exists in every language with an English gloss', () => {
    for (const lang of LANGS) {
      for (const f of CBAC_FIELDS) {
        const p = askField(lang, f, 'Ramesh');
        expect(p.text).toContain('Ramesh');
        expect(p.gloss).toContain('Ramesh');
        expect(FIELD_LABELS[f][lang]).toBeTruthy();
      }
      for (const k of keys) expect(message(lang, k).text.length).toBeGreaterThan(0);
      for (const s of DANGER_SIGNS) expect(DANGER_LABELS[s][lang]).toBeTruthy();
    }
  });
  it('the alcohol question and noise prompt', () => {
    expect(askField('mr', 'alcoholDaily', 'Ramesh')).toEqual({ text: 'Ramesh रोज दारू पितात का?', gloss: 'Does Ramesh drink alcohol daily?' });
    expect(askField('hi', 'age', null).gloss).toBe("What is this person's age?");
    expect(message('mr', 'noise').gloss).toBe('Too much noise, please move closer and repeat.');
    expect(message('mr', 'whoIsThis').text).toBe('हे कोणते  आहेत?');
  });
  it('formats values per language', () => {
    expect(formatValue('mr', 'waistCm', 92)).toBe('92 सेमी');
    expect(formatValue('en', 'age', 48)).toBe('48 years');
    expect(formatValue('hi', 'alcoholDaily', true)).toBe('हाँ');
    expect(formatValue('ml', 'familyHistory', false)).toBe('ഇല്ല');
    expect(formatValue('mr', 'tobacco', 'daily')).toBe('रोज');
    expect(formatValue('en', 'sex', 'female')).toBe('Female');
    expect(formatValue('en', 'symptoms', [])).toBe('None');
    expect(formatValue('en', 'symptoms', ['fever', 'cough2w'])).toBe('Fever, Cough over 2 weeks');
    expect(formatValue('en', 'age', null)).toBe('—');
    expect(word('ml', 'yes')).toBe('ഉണ്ട്');
  });
  it('confirm, out-of-range and switch prompts', () => {
    expect(confirmValuePrompt('mr', 'waistCm', 92)).toEqual({ text: 'मी 92 सेमी ऐकले, बरोबर आहे का?', gloss: 'I heard 92 cm, is that right?' });
    expect(outOfRangePrompt('hi', 'waistCm', 920).gloss).toBe('I heard 920. That is not possible for Waist. Please say it again.');
    expect(switchLangPrompt('mr', 'hi')).toEqual({ text: 'हिंदी मध्ये बदलायचे का?', gloss: 'Switch to Hindi?' });
  });
  it('reads back the CBAC entry with score and referral', () => {
    const v: CbacValues = { age: 48, sex: 'male', tobacco: 'daily', alcoholDaily: false, waistCm: 92, exercise150: false, familyHistory: true, symptoms: [] };
    const r = readBackCbac('mr', 'Ramesh', v, cbacScore(v));
    expect(r.gloss).toBe('Ramesh. Age: 48 years. Sex: Male. Tobacco: Daily. Alcohol: No. Waist: 92 cm. Exercise: No. Family history: Yes. Symptoms: None. Score 7. Refer for NCD screening.');
    expect(r.text).toContain('कंबर: 92 सेमी');
    const low = { ...v, tobacco: 'never' as const, familyHistory: false };
    expect(readBackCbac('hi', null, low, cbacScore(low)).gloss).toBe('Age: 48 years. Sex: Male. Tobacco: Never. Alcohol: No. Waist: 92 cm. Exercise: No. Family history: No. Symptoms: None. Score 3.');
  });
  it('reads back the newborn note', () => {
    const r = readBackNewborn('mr', 'बाळाचे पाय थंड', ['cold', 'notFeeding'], ['breathing', 'cord']);
    expect(r.gloss).toBe('Danger signs: Cold to touch, Not feeding well. Not checked: Breathing, Cord.');
    expect(r.text).toBe('बाळाचे पाय थंड. धोक्याची लक्षणे: अंग थंड, नीट दूध पीत नाही. तपासले नाही: श्वास, नाळ.');
    expect(readBackNewborn('hi', 'ठीक है', [], []).gloss).toBe('No danger sign found.');
    expect(readBackNewborn('mr', '', ['cold'], []).text).toBe('धोक्याची लक्षणे: अंग थंड.');
  });
});
