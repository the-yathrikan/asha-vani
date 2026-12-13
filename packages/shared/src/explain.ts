import type { CbacField, CbacFields, CbacScore, CbacTraceEntry, CbacTraceRule, CbacValues, Conflict, OutOfRange } from './schemas/cbac';
import { CBAC_FIELDS } from './schemas/cbac';
import type { DetectedDanger, NewbornLlmOutput, NewbornTraceEntry, NewbornTraceRule } from './schemas/newborn';
import { cbacScore, LOW_FIELD_CONFIDENCE } from './cbac';

/** What produced the raw extraction: the shared rules (offline, dev, fallback) or an LLM. */
export type ExtractEngine = 'rules' | 'llm';

/**
 * The check that decided each CBAC field. Takes the fields before conflicts and range checks
 * cleared them, so the confidence shown is the one the extractor gave.
 */
export function cbacTrace(
  fields: CbacFields,
  conflicts: readonly Conflict[],
  outOfRange: readonly OutOfRange[],
  engine: ExtractEngine,
  prefilled: readonly CbacField[] = [],
): CbacTraceEntry[] {
  const out: CbacTraceEntry[] = [];
  for (const field of CBAC_FIELDS) {
    const f = fields[field];
    let rule: CbacTraceRule;
    if (conflicts.some((c) => c.field === field)) rule = 'contradiction';
    else if (outOfRange.some((o) => o.field === field)) rule = 'out-of-range';
    else if (f.value === null) continue;
    else if (prefilled.includes(field)) rule = 'prefilled';
    else if (f.confidence < LOW_FIELD_CONFIDENCE) rule = 'low-confidence';
    else if (field === 'age' || field === 'waistCm') rule = 'range-ok';
    else rule = engine === 'llm' ? 'llm' : 'phrase-list';
    out.push({ field, rule, confidence: f.confidence, sourceText: f.sourceText });
  }
  return out;
}

/** Which matcher found each danger sign. With the rules engine both passes are the reviewed phrase list. */
export function newbornTrace(signs: readonly DetectedDanger[], llmSigns: NewbornLlmOutput['dangerSigns'], engine: ExtractEngine): NewbornTraceEntry[] {
  return signs.map((d) => {
    const rule: NewbornTraceRule = engine === 'rules' || d.source === 'phrase' ? 'phrase-list' : d.source === 'llm' ? 'llm' : 'phrase-list+llm';
    const llm = llmSigns.find((l) => l.sign === d.sign);
    // Phrase-only hits use the rule extractor's own scale: exact 0.9, fuzzy 0.6.
    return { sign: d.sign, rule, confidence: llm ? llm.confidence : d.certainty === 'matched' ? 0.9 : 0.6 };
  });
}

/** Plain-English names for every rule, as shown in the "Explain" view. */
export const TRACE_RULE_LABELS: Record<CbacTraceRule | NewbornTraceRule, string> = {
  contradiction: 'contradiction resolved',
  'out-of-range': 're-asked: out of range',
  prefilled: 'from her list',
  'low-confidence': 're-asked: low confidence',
  'range-ok': 'range ok',
  'phrase-list': 'phrase-list match',
  llm: 'LLM match',
  'phrase-list+llm': 'phrase-list + LLM match',
};

export type ScoredField = keyof CbacScore['breakdown'];
/** One line of the score: "Age 40–49: +1"; points null = not known yet, so not scored. */
export interface ScoreLine {
  field: ScoredField;
  label: string;
  points: number | null;
}

const band = (x: number, low: number, high: number, unit = '') =>
  x <= low ? `up to ${low}${unit}` : x <= high ? `${low + 1}–${high}${unit}` : `over ${high}${unit}`;

/** The CBAC Part A score, line by line, from the same scoring the form uses. */
export function cbacScoreLines(v: CbacValues): ScoreLine[] {
  const s = cbacScore(v);
  const points = (f: ScoredField) => (s.unscored.includes(f) ? null : s.breakdown[f]);
  const age = v.age === null ? 'Age' : `Age ${v.age < 40 ? 'under 40' : v.age < 50 ? '40–49' : v.age < 60 ? '50–59' : '60+'}`;
  const waist =
    v.waistCm === null || v.sex === null
      ? 'Waist'
      : `Waist ${v.waistCm} cm (${v.sex}: ${v.sex === 'male' ? band(v.waistCm, 90, 100, ' cm') : band(v.waistCm, 80, 90, ' cm')})`;
  return [
    { field: 'age', label: age, points: points('age') },
    { field: 'tobacco', label: v.tobacco === null ? 'Tobacco' : `Tobacco ${v.tobacco}`, points: points('tobacco') },
    { field: 'alcoholDaily', label: v.alcoholDaily === false ? 'No daily alcohol' : 'Alcohol daily', points: points('alcoholDaily') },
    { field: 'waistCm', label: waist, points: points('waistCm') },
    { field: 'exercise150', label: v.exercise150 === false ? 'Exercise under 150 min/week' : 'Exercise 150+ min/week', points: points('exercise150') },
    { field: 'familyHistory', label: v.familyHistory === false ? 'No family history' : 'Family history', points: points('familyHistory') },
  ];
}
