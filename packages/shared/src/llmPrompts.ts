import type { Lang } from './schemas/common';
import type { CbacFields } from './schemas/cbac';

/** Prompt strings for the LLM adapter. Output must match the JSON schema sent alongside. */

export const CBAC_SYSTEM_PROMPT = `You extract CBAC (Community Based Assessment Checklist) fields from what an ASHA health worker in rural India said.
Speech may be Marathi, Hindi, Malayalam or English, code-mixed, with numbers in any language or script.
Rules:
- Return JSON only, matching the schema. Never invent values: use null when a field was not said.
- For every field give value, sourceText (her exact words that gave the value, copied from the transcript) and confidence 0..1.
- tobacco: "never" | "sometimes" | "daily" (bidi, cigarette, gutkha, kharra, khaini count as tobacco).
- alcoholDaily: true only if she says the person drinks daily; false if never or only sometimes.
- exercise150: true if at least 150 minutes of physical activity a week, false if less.
- familyHistory: true if a parent or sibling has diabetes, high BP or heart disease.
- symptoms: list of cough2w, fever, bloodSputum, weightLoss, nightSweats, breathless; [] if she said none.
- waistCm in centimetres; age in years.
- mentions: EVERY statement about a field, even ones that contradict each other ("never smoked" and "smokes bidi" are two mentions). value is a string: tobacco "never"|"sometimes"|"daily"|"current", booleans "true"|"false", numbers as digits.
- name: the person's name if said first or clearly.
- language: the main language of the transcript ("en" if only English).`;

export const CBAC_CORRECTION_PROMPT = `${CBAC_SYSTEM_PROMPT}
This is a CORRECTION to an existing form (given as JSON). Fill ONLY the fields the correction changes; every other field must be null with confidence 0. name must be null.`;

export const NEWBORN_SYSTEM_PROMPT = `You read a home-based newborn care visit note spoken by an ASHA worker (Marathi, Hindi, Malayalam or English, code-mixed).
Return JSON only, matching the schema.
- dangerSigns: every possible danger sign from this list: notFeeding, cold, fever, fastBreathing, chestIndrawing, convulsions, lethargic, jaundice, cordInfection, vomiting, diarrhoeaBlood, skinPustules, bleeding. sourceText is her exact words. If unsure, still include it with a lower confidence — never drop a possible danger sign.
- mentionedChecks: which of temperature, feeding, breathing, cord she talked about (normal or not).
- note: a short clean version of her note in the same language.
- language: main language of the transcript.`;

export function cbacUserPrompt(transcript: string, lang: Lang, currentForm?: CbacFields): string {
  const form = currentForm ? `\nCurrent form JSON: ${JSON.stringify(currentForm)}` : '';
  return `Worker's language setting: ${lang}${form}\nTranscript: """${transcript}"""`;
}

export function newbornUserPrompt(transcript: string, lang: Lang): string {
  return `Worker's language setting: ${lang}\nTranscript: """${transcript}"""`;
}
