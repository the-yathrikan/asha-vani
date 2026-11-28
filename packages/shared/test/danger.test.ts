import { describe, expect, it } from 'vitest';
import { DANGER_PHRASES, DANGER_SIGNS, LANGS, matchDangerPhrases, mentionedChecks, mergeDangerSigns, NewbornLlmOutputSchema, ruleExtractNewborn, unmentionedChecks } from '../src';

const MR = 'बाळाचे पाय थंड लागतात, नीट दूध ओढत नाही';

describe('danger phrase list', () => {
  it('has phrases for every sign in every language', () => {
    for (const lang of [...LANGS, 'en' as const]) {
      for (const sign of DANGER_SIGNS) expect(DANGER_PHRASES[lang][sign].length, `${lang}.${sign}`).toBeGreaterThan(0);
    }
  });
});

describe('matchDangerPhrases', () => {
  it('finds cold and not feeding in the Marathi example, quoting her words', () => {
    const hits = matchDangerPhrases(MR);
    expect(hits).toEqual([
      { sign: 'cold', sourceText: 'बाळाचे पाय थंड लागतात', certainty: 'matched', needsConfirmation: false, source: 'phrase' },
      { sign: 'notFeeding', sourceText: 'नीट दूध ओढत नाही', certainty: 'matched', needsConfirmation: false, source: 'phrase' },
    ]);
  });
  it('negation cancels simple signs but not negative phrases', () => {
    expect(matchDangerPhrases('ताप नाही')).toEqual([]);
    expect(matchDangerPhrases('no fever, baby is fine')).toEqual([]);
    expect(matchDangerPhrases('बच्चा दूध नहीं पीता').map((h) => h.sign)).toEqual(['notFeeding']);
    expect(matchDangerPhrases('കുഞ്ഞ് പാൽ കുടിക്കുന്നില്ല').map((h) => h.sign)).toEqual(['notFeeding']);
  });
  it('fuzzy matches misheard words as uncertain, and upgrades to matched', () => {
    const fuzzy = matchDangerPhrases('बाळाला कावीड आहे');
    expect(fuzzy).toEqual([expect.objectContaining({ sign: 'jaundice', certainty: 'uncertain', needsConfirmation: true })]);
    const both = matchDangerPhrases('बाळाला कावीड आहे, कावीळ झाली');
    expect(both.find((h) => h.sign === 'jaundice')?.certainty).toBe('matched');
  });
  it('code-mixed English', () => {
    expect(matchDangerPhrases('baby has fast breathing and fits').map((h) => h.sign).sort()).toEqual(['convulsions', 'fastBreathing']);
  });
  it('does not fuzzy-match very short phrases', () => {
    expect(matchDangerPhrases('तापा')).toEqual([expect.objectContaining({ sign: 'fever', certainty: 'matched' })]);
    expect(matchDangerPhrases('फोन')).toEqual([]);
  });
});

describe('mergeDangerSigns', () => {
  it('keeps everything; LLM-only signs need confirmation; agreement upgrades fuzzy hits', () => {
    const phrase = matchDangerPhrases('बाळाला कावीड आहे, बाळाचे पाय थंड');
    const merged = mergeDangerSigns(phrase, [
      { sign: 'jaundice', sourceText: 'कावीड', confidence: 0.9 },
      { sign: 'cold', sourceText: 'पाय थंड', confidence: 0.5 },
      { sign: 'lethargic', sourceText: 'सुस्त', confidence: 0.4 },
    ]);
    expect(merged.map((m) => [m.sign, m.certainty, m.source])).toEqual([
      ['cold', 'matched', 'both'],
      ['lethargic', 'uncertain', 'llm'],
      ['jaundice', 'matched', 'both'],
    ]);
    const lowAgree = mergeDangerSigns(matchDangerPhrases('बाळाला कावीड आहे'), [{ sign: 'jaundice', sourceText: 'x', confidence: 0.5 }]);
    expect(lowAgree[0]).toMatchObject({ certainty: 'uncertain', needsConfirmation: true });
  });
});

describe('checks', () => {
  it('lists unmentioned checks for the example', () => {
    const m = mentionedChecks(MR);
    expect(m).toEqual(['temperature', 'feeding']);
    expect(unmentionedChecks(m)).toEqual(['breathing', 'cord']);
  });
  it('a danger sign implies its check; signs without a check are ignored', () => {
    expect(mentionedChecks('something', ['cordInfection', 'vomiting'])).toEqual(['cord']);
    expect(mentionedChecks('breathing is normal, cord is dry')).toEqual(['breathing', 'cord']);
  });
});

describe('ruleExtractNewborn', () => {
  it('returns a schema-valid output', () => {
    const o = ruleExtractNewborn(MR, 'mr');
    expect(NewbornLlmOutputSchema.parse(o)).toEqual(o);
    expect(o.dangerSigns.map((d) => [d.sign, d.confidence])).toEqual([['cold', 0.9], ['notFeeding', 0.9]]);
    expect(ruleExtractNewborn('बाळाला कावीड', 'mr').dangerSigns[0]?.confidence).toBe(0.6);
  });
});
