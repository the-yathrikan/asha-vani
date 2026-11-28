/** Text helpers shared by the rule extractor, danger matching and answer parsing. */

const DEVANAGARI_DIGITS = '०१२३४५६७८९';
const MALAYALAM_DIGITS = '൦൧൨൩൪൫൬൭൮൯';

/** Converts Devanagari and Malayalam digits to ASCII so "९२" and "൯൨" read as 92. */
export function toAsciiDigits(text: string): string {
  return text.replace(/[०-९൦-൯]/g, (d) => {
    const i = DEVANAGARI_DIGITS.indexOf(d);
    return String(i >= 0 ? i : MALAYALAM_DIGITS.indexOf(d));
  });
}

/**
 * Lower-cases, NFC-normalises, folds common Devanagari spelling variants
 * (nukta, chandrabindu→anusvara) and strips punctuation.
 */
export function normalizeText(text: string): string {
  return toAsciiDigits(text.normalize('NFC'))
    .toLowerCase()
    .replace(/़/g, '') // nukta: ड़ → ड
    .replace(/ँ/g, 'ं') // chandrabindu → anusvara: हाँ → हां
    .replace(/[​-‍﻿]/g, '') // zero-width joiners
    .replace(/[^\p{L}\p{M}\p{N}\s.]/gu, ' ')
    .replace(/(?<!\d)\.|\.(?!\d)/g, ' ') // keep decimal points only
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokens(text: string): string[] {
  const n = normalizeText(text);
  return n ? n.split(' ') : [];
}

/** Splits speech into clauses on punctuation and spoken joiners, keeping her original words. */
export function clauses(text: string): string[] {
  return text
    .split(/[,.;!?।\n]+|\s+(?:and|but|आणि|पण|और|लेकिन|पर)\s+/u)
    .map((c) => c.trim())
    .filter((c) => c.length > 0);
}

const NEGATIONS = new Set([
  'no', 'not', 'never', 'nope', "doesn't", 'doesnt', 'dont', "don't", 'nil', 'none',
  'नाही', 'नाहीत', 'नको', 'कधीच', 'नहीं', 'नही', 'नहि', 'मत',
  'ഇല്ല', 'ഇല്ലാ', 'വേണ്ട', 'ഒരിക്കലും',
]);

/** True if the clause contains a negation word ("no", "नाही", "नहीं", "ഇല്ല"…). */
export function hasNegation(clause: string): boolean {
  return tokens(clause).some((t) => NEGATIONS.has(t) || t.endsWith('ില്ല'));
}

/** Matches whole words or phrases inside normalised text, so "हो" does not match inside "होते". */
export function containsPhrase(text: string, phrase: string): boolean {
  const hay = ` ${normalizeText(text)} `;
  const needle = normalizeText(phrase);
  return needle.length > 0 && hay.includes(` ${needle} `);
}

/** Matches a phrase as a prefix of words, which tolerates Marathi/Malayalam suffixes ("बाळाचे", "ശ്വാസമെടുക്കാൻ"). */
export function containsStem(text: string, stem: string): boolean {
  const hay = ` ${normalizeText(text)}`;
  const needle = normalizeText(stem);
  return needle.length > 0 && hay.includes(` ${needle}`);
}

export function levenshtein(a: string, b: string): number {
  const prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    let diag = prev[0]!;
    prev[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const tmp = prev[j]!;
      prev[j] = Math.min(prev[j]! + 1, prev[j - 1]! + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length]!;
}

/** 1 = identical, 0 = completely different. */
export function similarity(a: string, b: string): number {
  const max = Math.max(a.length, b.length);
  return max === 0 ? 1 : 1 - levenshtein(a, b) / max;
}
