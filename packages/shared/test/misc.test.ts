import { describe, expect, it } from 'vitest';
import {
  ageInYears, alertSmsVars, cbacDue, cbacUserPrompt, currentVisitDay, dayOfLife, foldLatin, indiaToday, initialsOf,
  isLowSpeechConfidence, isVisitDay, metaphoneKeys, nameMatchScore, newbornUserPrompt, parseConfirm, parseNumberAnswer,
  parseSexAnswer, parseTobaccoAnswer, parseYesNo, rankNameMatches, renderAlertSms, smsLink, transliterate, trigramSimilarity,
  trigrams, visitDueToday, emptyCbacFields, CBAC_CORRECTION_PROMPT, CBAC_SYSTEM_PROMPT, NEWBORN_SYSTEM_PROMPT,
} from '../src';

describe('answers', () => {
  it.each([
    ['हो', 'yes'], ['होय', 'yes'], ['नाही', 'no'], ['हाँ जी', 'yes'], ['नहीं', 'no'], ['ഉണ്ട്', 'yes'], ['ഇല്ല', 'no'],
    ['കുടിക്കില്ല', 'no'], ['yes', 'yes'], ['no', 'no'], ['होते', null], ['हो नाही', null], ['', null],
  ] as const)('parseYesNo(%s) = %s', (t, r) => expect(parseYesNo(t)).toBe(r));
  it('parseConfirm', () => {
    expect(parseConfirm('बरोबर')).toBe(true);
    expect(parseConfirm('सही है')).toBe(true);
    expect(parseConfirm('ശരി')).toBe(true);
    expect(parseConfirm('बरोबर नाही')).toBe(false);
    expect(parseConfirm('waist is 94')).toBe(false);
  });
  it('parseTobaccoAnswer', () => {
    expect(parseTobaccoAnswer('कधी कधी')).toBe('sometimes');
    expect(parseTobaccoAnswer('रोज')).toBe('daily');
    expect(parseTobaccoAnswer('नाही')).toBe('never');
    expect(parseTobaccoAnswer('never')).toBe('never');
    expect(parseTobaccoAnswer('ഒരിക്കലുമില്ല')).toBe('never');
    expect(parseTobaccoAnswer('हो')).toBeNull();
  });
  it('parseSexAnswer and numbers', () => {
    expect(parseSexAnswer('महिला')).toBe('female');
    expect(parseSexAnswer('पुरुष')).toBe('male');
    expect(parseSexAnswer('male')).toBe('male');
    expect(parseSexAnswer('हो')).toBeNull();
    expect(parseNumberAnswer('कंबर ९४')).toBe(94);
    expect(parseNumberAnswer('92.5 cm')).toBe(92.5);
    expect(parseNumberAnswer('नाही')).toBeNull();
  });
  it('speech confidence: missing and 0 are low', () => {
    expect(isLowSpeechConfidence(undefined)).toBe(true);
    expect(isLowSpeechConfidence(null)).toBe(true);
    expect(isLowSpeechConfidence(0)).toBe(true);
    expect(isLowSpeechConfidence(0.59)).toBe(true);
    expect(isLowSpeechConfidence(Number.NaN)).toBe(true);
    expect(isLowSpeechConfidence(0.6)).toBe(false);
  });
});

describe('transliteration and name matching', () => {
  it('transliterates Devanagari and Malayalam', () => {
    expect(transliterate('रमेश पाटील')).toBe('ramesh patil');
    expect(transliterate('सुनीता')).toBe('sunita');
    expect(transliterate('कृष्णा')).toBe('krishna');
    expect(transliterate('अंजली')).toBe('anjali');
    expect(transliterate('संतोष')).toBe('santosh');
    expect(transliterate('राम:')).toBe('ram:');
    expect(transliterate('दुःख')).toBe('duhkh');
    expect(transliterate('രാജൻ')).toBe('rajan');
    expect(transliterate('അമ്മ')).toBe('amma');
    expect(transliterate('Ramesh')).toBe('ramesh');
  });
  it('initials', () => {
    expect(initialsOf('Ramesh Patil')).toBe('R.P.');
    expect(initialsOf('रमेश पाटील')).toBe('R.P.');
    expect(initialsOf('123')).toBe('');
  });
  it('trigram similarity like pg_trgm', () => {
    expect(trigrams('ab').size).toBe(3);
    expect(trigramSimilarity('ramesh', 'ramesh')).toBe(1);
    expect(trigramSimilarity('', 'ramesh')).toBe(0);
    expect(trigramSimilarity('ramesh', 'rakesh')).toBeGreaterThan(0.2);
  });
  it('metaphone and folding', () => {
    expect(metaphoneKeys('ramesh')).toEqual(['RMX']);
    expect(metaphoneKeys('smith').length).toBe(2);
    expect(foldLatin('Shaameen Wadkar!')).toBe('shamin vadkar');
  });
  it('ranks sound-alike names across scripts', () => {
    const people = [
      { id: '1', name: 'Ramesh Patil' }, { id: '2', name: 'Rakesh More' }, { id: '3', name: 'Suresh Jadhav' },
      { id: '4', name: 'Ramesh Pawar' }, { id: '5', name: 'Zzz' },
    ];
    const r = rankNameMatches('रमेश', people);
    expect(r.map((p) => p.id)).toEqual(['1', '4', '2']);
    expect(rankNameMatches('Ramesh', people, 1)).toHaveLength(1);
    expect(nameMatchScore('', 'Ramesh')).toBe(0);
  });
});

describe('visits', () => {
  it('day of life and visit schedule', () => {
    expect(dayOfLife('2026-11-28', '2026-11-28')).toBe(1);
    expect(dayOfLife('2026-11-22', '2026-11-28')).toBe(7);
    expect(isVisitDay(7)).toBe(true);
    expect(isVisitDay(8)).toBe(false);
    expect(visitDueToday('2026-11-22', '2026-11-28')).toBe(7);
    expect(visitDueToday('2026-11-21', '2026-11-28')).toBeNull();
    expect(currentVisitDay('2026-11-21', '2026-11-28')).toBe(7);
    expect(currentVisitDay('2026-11-29', '2026-11-28')).toBeNull();
  });
  it('age and CBAC due', () => {
    expect(ageInYears('1978-06-01', '2026-11-28')).toBe(48);
    expect(ageInYears('1978-12-01', '2026-11-28')).toBe(47);
    expect(ageInYears('1978-11-29', '2026-11-28')).toBe(47);
    expect(cbacDue('2000-01-01', '2026-11-28', null)).toBe(false);
    expect(cbacDue('1978-06-01', '2026-11-28', null)).toBe(true);
    expect(cbacDue('1978-06-01', '2026-11-28', '2026-01-01')).toBe(false);
    expect(cbacDue('1978-06-01', '2026-11-28', '2025-11-01')).toBe(true);
  });
  it('India date', () => {
    expect(indiaToday(new Date('2026-11-27T19:00:00Z'))).toBe('2026-11-28');
    expect(indiaToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('sms', () => {
  it('builds the DLT template with initials only', () => {
    const vars = alertSmsVars({ beneficiaryName: 'Lata Shinde', visitDay: 3, signs: ['cold', 'notFeeding'], audioUrl: 'https://x/a', ashaName: 'Sunita Kale' });
    const text = renderAlertSms(vars);
    expect(text).toBe('ASHA Vaani alert: newborn of L.S. (visit day 3) has danger signs: Cold to touch, Not feeding well. Listen: https://x/a - S.K.');
    expect(text).not.toContain('Lata');
    const empty = alertSmsVars({ beneficiaryName: '1', visitDay: null, signs: [], audioUrl: null, ashaName: '' });
    expect(empty).toEqual({ initials: '-', day: '-', signs: '-', link: '-', asha: 'ASHA' });
    expect(smsLink('+919800000000', 'a b')).toBe('sms:+919800000000?body=a%20b');
  });
});

describe('llm prompts', () => {
  it('include transcript and current form', () => {
    expect(cbacUserPrompt('waist 94', 'mr')).toContain('"""waist 94"""');
    expect(cbacUserPrompt('waist 94', 'mr', emptyCbacFields())).toContain('Current form JSON');
    expect(newbornUserPrompt('x', 'hi')).toContain('hi');
    expect(CBAC_CORRECTION_PROMPT.startsWith(CBAC_SYSTEM_PROMPT)).toBe(true);
    expect(NEWBORN_SYSTEM_PROMPT).toContain('never drop');
  });
});
