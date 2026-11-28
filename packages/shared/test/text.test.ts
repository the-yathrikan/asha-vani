import { describe, expect, it } from 'vitest';
import { clauses, containsPhrase, containsStem, hasNegation, levenshtein, normalizeText, similarity, toAsciiDigits, tokens } from '../src';

describe('text', () => {
  it('converts native digits', () => {
    expect(toAsciiDigits('कंबर ९२ / ൯൪')).toBe('कंबर 92 / 94');
  });
  it('normalises spelling variants and punctuation, keeping decimals', () => {
    expect(normalizeText('हाँ, बड़ा!  92.5 cm.')).toBe('हां बडा 92.5 cm');
    expect(normalizeText('a​b')).toBe('ab');
    expect(tokens('')).toEqual([]);
    expect(tokens('Waist 92')).toEqual(['waist', '92']);
  });
  it('splits clauses on punctuation and joiners', () => {
    expect(clauses('a, b. c and d आणि e। f')).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });
  it('negation', () => {
    expect(hasNegation('no cough')).toBe(true);
    expect(hasNegation('खोकला नाही')).toBe(true);
    expect(hasNegation('പുകവലിക്കില്ല')).toBe(true);
    expect(hasNegation('कभी कभी')).toBe(false);
  });
  it('phrase and stem matching respect word starts', () => {
    expect(containsPhrase('हो', 'हो')).toBe(true);
    expect(containsPhrase('होते', 'हो')).toBe(false);
    expect(containsPhrase('x', '')).toBe(false);
    expect(containsStem('बाळाचे पाय', 'बाळ')).toBe(true);
    expect(containsStem('xबाळ', 'बाळ')).toBe(false);
    expect(containsStem('x', '!')).toBe(false);
  });
  it('edit distance', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(similarity('', '')).toBe(1);
    expect(similarity('abcd', 'abce')).toBe(0.75);
  });
});
