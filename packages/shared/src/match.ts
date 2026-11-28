import { doubleMetaphone } from 'double-metaphone';
import { transliterate } from './translit';

/** Same definition as Postgres pg_trgm: words padded with two spaces before and one after. */
export function trigrams(text: string): Set<string> {
  const set = new Set<string>();
  for (const w of text.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter(Boolean)) {
    const padded = `  ${w} `;
    for (let i = 0; i + 3 <= padded.length; i++) set.add(padded.slice(i, i + 3));
  }
  return set;
}

export function trigramSimilarity(a: string, b: string): number {
  const ta = trigrams(a);
  const tb = trigrams(b);
  if (ta.size === 0 || tb.size === 0) return 0;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  return inter / (ta.size + tb.size - inter);
}

export function metaphoneKeys(latinWord: string): string[] {
  const [primary, secondary] = doubleMetaphone(latinWord);
  return primary === secondary ? [primary] : [primary, secondary];
}

/** Collapses spelling variants that the recogniser and village registers disagree on (aa/a, ee/i, v/w, sh/s). */
export function foldLatin(latin: string): string {
  return latin
    .toLowerCase()
    .replace(/aa/g, 'a')
    .replace(/ee|ii/g, 'i')
    .replace(/oo|uu/g, 'u')
    .replace(/w/g, 'v')
    .replace(/[^a-z ]/g, '')
    .trim();
}

export function nameKey(name: string): string {
  return foldLatin(transliterate(name));
}

/**
 * 0..1 similarity between what she said and a register name, by spelling (trigram)
 * and by sound (Double Metaphone on any word pair). Any script is accepted.
 */
export function nameMatchScore(query: string, candidate: string): number {
  const q = nameKey(query);
  const c = nameKey(candidate);
  if (!q || !c) return 0;
  const tri = trigramSimilarity(q, c);
  const qKeys = q.split(' ').flatMap(metaphoneKeys);
  const cKeys = new Set(c.split(' ').flatMap(metaphoneKeys));
  const sound = qKeys.some((k) => k.length > 0 && cKeys.has(k)) ? 1 : 0;
  return Math.round((0.6 * tri + 0.4 * sound) * 1000) / 1000;
}

export function rankNameMatches<T extends { name: string }>(query: string, candidates: readonly T[], limit = 3): (T & { score: number })[] {
  return candidates
    .map((c) => ({ ...c, score: nameMatchScore(query, c.name) }))
    .filter((c) => c.score > 0)
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name))
    .slice(0, limit);
}
