import type { EditVia } from './schemas/common';
import type { CbacField, CbacFields, CbacValues, Conflict, OutOfRange, RangedField, StoredCbacFields, Symptom, Tobacco } from './schemas/cbac';
import { CBAC_FIELDS } from './schemas/cbac';
import { inRange, LOW_FIELD_CONFIDENCE, parseMentionValue, RANGES } from './cbac';

/** One thing the confirm screen asks aloud, in order. */
export type CbacQuestion =
  | { kind: 'conflict'; field: CbacField; options: Conflict['options'] }
  | { kind: 'outOfRange'; field: RangedField; heardValue: number }
  | { kind: 'confirmValue'; field: CbacField; value: NonNullable<CbacValues[CbacField]> }
  | { kind: 'missing'; field: CbacField };

export interface CbacDraft {
  fields: StoredCbacFields;
  conflicts: Conflict[];
  outOfRange: OutOfRange[];
}

export type CbacAnswer =
  | { kind: 'yes' }
  | { kind: 'no' }
  | { kind: 'option'; index: number }
  | { kind: 'value'; value: number | Tobacco | 'male' | 'female' | Symptom[] };

export type AnswerKind = 'yesno' | 'tobacco' | 'number' | 'sex' | 'symptoms' | 'option';

export function answerKindFor(q: CbacQuestion): AnswerKind {
  if (q.kind === 'conflict') return 'option';
  if (q.kind === 'confirmValue') return 'yesno';
  if (q.kind === 'outOfRange') return 'number';
  switch (q.field) {
    case 'age':
    case 'waistCm':
      return 'number';
    case 'tobacco':
      return 'tobacco';
    case 'sex':
      return 'sex';
    case 'symptoms':
      return 'symptoms';
    default:
      return 'yesno';
  }
}

export function withEdits(fields: CbacFields): StoredCbacFields {
  const out = {} as Record<CbacField, unknown>;
  for (const f of CBAC_FIELDS) out[f] = { ...fields[f], edits: [] };
  return out as StoredCbacFields;
}

/** Conflicts first, then impossible values, then unsure values, then missing fields. */
export function cbacQuestions(d: CbacDraft): CbacQuestion[] {
  const qs: CbacQuestion[] = [];
  const pending = new Set<CbacField>();
  for (const c of d.conflicts) {
    qs.push({ kind: 'conflict', field: c.field, options: c.options });
    pending.add(c.field);
  }
  for (const o of d.outOfRange) {
    if (pending.has(o.field)) continue;
    qs.push({ kind: 'outOfRange', field: o.field, heardValue: o.heardValue });
    pending.add(o.field);
  }
  for (const f of CBAC_FIELDS) {
    const v = d.fields[f];
    if (v.value !== null && v.confidence < LOW_FIELD_CONFIDENCE) qs.push({ kind: 'confirmValue', field: f, value: v.value });
  }
  for (const f of CBAC_FIELDS) {
    if (d.fields[f].value === null && !pending.has(f)) qs.push({ kind: 'missing', field: f });
  }
  return qs;
}

export function nextCbacQuestion(d: CbacDraft): CbacQuestion | null {
  return cbacQuestions(d)[0] ?? null;
}

function setField(d: CbacDraft, field: CbacField, value: unknown, sourceText: string | null, via: EditVia, at: string): CbacDraft {
  const prev = d.fields[field];
  const fields = {
    ...d.fields,
    [field]: {
      value,
      sourceText: sourceText ?? prev.sourceText,
      confidence: value === null ? 0 : 1,
      edits: [...prev.edits, { from: prev.value, to: value, at, via }],
    },
  } as StoredCbacFields;
  return { ...d, fields };
}

function setNumber(d: CbacDraft, field: RangedField, value: number, sourceText: string | null, via: EditVia, at: string): CbacDraft {
  const others = d.outOfRange.filter((o) => o.field !== field);
  if (!inRange(field, value)) {
    return { ...d, outOfRange: [...others, { field, heardValue: value, ...RANGES[field], sourceText }] };
  }
  return { ...setField(d, field, value, sourceText, via, at), outOfRange: others };
}

/**
 * Applies her answer to one question. Unusable answers (wrong kind) leave the
 * draft unchanged so the same question is asked again.
 */
export function applyCbacAnswer(d: CbacDraft, q: CbacQuestion, a: CbacAnswer, via: EditVia, at: string, sourceText: string | null = null): CbacDraft {
  switch (q.kind) {
    case 'conflict': {
      if (a.kind !== 'option') return d;
      const opt = q.options[a.index];
      if (!opt) return d;
      const next = setField(d, q.field, parseMentionValue(q.field, opt.value), opt.sourceText, via, at);
      return { ...next, conflicts: d.conflicts.filter((c) => c.field !== q.field) };
    }
    case 'outOfRange':
      return a.kind === 'value' && typeof a.value === 'number' ? setNumber(d, q.field, a.value, sourceText, via, at) : d;
    case 'confirmValue':
      if (a.kind === 'yes') return setField(d, q.field, q.value, null, via, at);
      if (a.kind === 'no') return setField(d, q.field, null, null, via, at);
      return d;
    case 'missing': {
      const kind = answerKindFor(q);
      if (kind === 'yesno') {
        if (a.kind !== 'yes' && a.kind !== 'no') return d;
        return setField(d, q.field, a.kind === 'yes', sourceText, via, at);
      }
      if (kind === 'symptoms') {
        if (a.kind === 'no') return setField(d, q.field, [], sourceText, via, at);
        return a.kind === 'value' && Array.isArray(a.value) ? setField(d, q.field, a.value, sourceText, via, at) : d;
      }
      if (a.kind !== 'value') return d;
      if (kind === 'number') return typeof a.value === 'number' ? setNumber(d, q.field as RangedField, a.value, sourceText, via, at) : d;
      const ok = kind === 'tobacco' ? ['never', 'sometimes', 'daily'] : ['male', 'female'];
      return typeof a.value === 'string' && ok.includes(a.value) ? setField(d, q.field, a.value, sourceText, via, at) : d;
    }
  }
}

/** Merges a spoken correction ("waist is 94"): only fields the correction filled are changed. */
export function mergeCorrection(current: StoredCbacFields, correction: CbacFields, at: string): { fields: StoredCbacFields; changed: CbacField[] } {
  const fields = { ...current } as Record<CbacField, StoredCbacFields[CbacField]>;
  const changed: CbacField[] = [];
  for (const f of CBAC_FIELDS) {
    const c = correction[f];
    if (c.value === null || JSON.stringify(c.value) === JSON.stringify(current[f].value)) continue;
    fields[f] = { ...c, edits: [...current[f].edits, { from: current[f].value, to: c.value, at, via: 'voice' }] } as never;
    changed.push(f);
  }
  return { fields: fields as StoredCbacFields, changed };
}
