import type { Lang, Sex } from './schemas/common';
import type { CbacField, CbacFields, CbacLlmOutput } from './schemas/cbac';
import type { NewbornLlmOutput } from './schemas/newborn';
import type { ExtractCbacResponse, ExtractNewbornResponse } from './schemas/api';
import { CBAC_FIELDS } from './schemas/cbac';
import { NEWBORN_CHECKS } from './schemas/newborn';
import { applyRangeChecks, cbacScore, clearConflicted, detectContradictions, emptyCbacFields, lowConfidenceFields, missingFields, valuesOf } from './cbac';
import { DANGER_PHRASES_VERSION, matchDangerPhrases, mentionedChecks, mergeDangerSigns, unmentionedChecks } from './danger';
import { resolveLanguage } from './language';
import { cbacTrace, newbornTrace, type ExtractEngine } from './explain';

export interface CbacAssembleInput {
  transcript: string;
  lang: Lang;
  mode: 'initial' | 'correction';
  currentForm?: CbacFields;
  sex?: Sex;
  /** Who produced `out`; decides "LLM match" vs "phrase-list match" in the trace. */
  engine?: ExtractEngine;
}

/**
 * Turns raw extractor output into the checked result. Runs on the server after the LLM
 * and on the phone after the offline rule extractor, so both apply identical rules:
 * correction merge, sex prefill, contradictions, range checks, scoring, language.
 */
export function assembleCbacExtraction(out: CbacLlmOutput, input: CbacAssembleInput): ExtractCbacResponse {
  const correction = input.mode === 'correction';
  let fields: CbacFields = out.fields;
  const changed: CbacField[] = [];
  if (correction) {
    // Only the fields the correction filled are replaced; everything else stays as she confirmed it.
    fields = { ...(input.currentForm ?? emptyCbacFields()) };
    for (const f of CBAC_FIELDS) {
      if (out.fields[f].value !== null) {
        fields = { ...fields, [f]: out.fields[f] };
        changed.push(f);
      }
    }
  }
  const prefilled = !!input.sex && fields.sex.value === null;
  if (prefilled) fields = { ...fields, sex: { value: input.sex!, sourceText: null, confidence: 1 } };
  const conflicts = detectContradictions(out.mentions).filter((c) => !correction || changed.includes(c.field));
  const ranged = applyRangeChecks(clearConflicted(fields, conflicts));
  return {
    name: correction ? { value: null, sourceText: null, confidence: 0 } : out.name,
    fields: ranged.fields,
    conflicts,
    outOfRange: ranged.outOfRange,
    missing: missingFields(ranged.fields),
    lowConfidence: lowConfidenceFields(ranged.fields),
    changed,
    score: cbacScore(valuesOf(ranged.fields)),
    trace: cbacTrace(fields, conflicts, ranged.outOfRange, input.engine ?? 'rules', prefilled ? ['sex'] : []),
    language: resolveLanguage(input.transcript, input.lang, out.language),
  };
}

/** The reviewed phrase list always runs, whatever the LLM said; nothing either finds is dropped. */
export function assembleNewbornExtraction(out: NewbornLlmOutput, input: { transcript: string; lang: Lang; engine?: ExtractEngine }): ExtractNewbornResponse {
  const dangerSigns = mergeDangerSigns(matchDangerPhrases(input.transcript), out.dangerSigns);
  const fromText = mentionedChecks(input.transcript, dangerSigns.map((d) => d.sign));
  const mentioned = NEWBORN_CHECKS.filter((c) => fromText.includes(c) || out.mentionedChecks.includes(c));
  return {
    dangerSigns,
    mentionedChecks: mentioned,
    unmentionedChecks: unmentionedChecks(mentioned),
    note: out.note.trim() || input.transcript,
    language: resolveLanguage(input.transcript, input.lang, out.language),
    phraseListVersion: DANGER_PHRASES_VERSION,
    trace: newbornTrace(dangerSigns, out.dangerSigns, input.engine ?? 'rules'),
  };
}
