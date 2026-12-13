import { z } from 'zod';
import { ConfidenceSchema, DetectedLangSchema, fieldValue, SexSchema, storedField } from './common';

export const TobaccoSchema = z.enum(['never', 'sometimes', 'daily']);
export type Tobacco = z.infer<typeof TobaccoSchema>;

export const SymptomSchema = z.enum(['cough2w', 'fever', 'bloodSputum', 'weightLoss', 'nightSweats', 'breathless']);
export type Symptom = z.infer<typeof SymptomSchema>;
export const SYMPTOMS: readonly Symptom[] = SymptomSchema.options;

/** The eight CBAC chips, in screen order. */
export const CBAC_FIELDS = ['age', 'sex', 'tobacco', 'alcoholDaily', 'waistCm', 'exercise150', 'familyHistory', 'symptoms'] as const;
export const CbacFieldSchema = z.enum(CBAC_FIELDS);
export type CbacField = z.infer<typeof CbacFieldSchema>;

const cbacValueSchemas = {
  age: z.number().int(),
  sex: SexSchema,
  tobacco: TobaccoSchema,
  alcoholDaily: z.boolean(),
  waistCm: z.number(),
  exercise150: z.boolean(),
  familyHistory: z.boolean(),
  symptoms: z.array(SymptomSchema).max(SYMPTOMS.length),
};

export const CbacFieldsSchema = z.object({
  age: fieldValue(cbacValueSchemas.age),
  sex: fieldValue(cbacValueSchemas.sex),
  tobacco: fieldValue(cbacValueSchemas.tobacco),
  alcoholDaily: fieldValue(cbacValueSchemas.alcoholDaily),
  waistCm: fieldValue(cbacValueSchemas.waistCm),
  exercise150: fieldValue(cbacValueSchemas.exercise150),
  familyHistory: fieldValue(cbacValueSchemas.familyHistory),
  symptoms: fieldValue(cbacValueSchemas.symptoms),
});
export type CbacFields = z.infer<typeof CbacFieldsSchema>;

export const StoredCbacFieldsSchema = z.object({
  age: storedField(cbacValueSchemas.age),
  sex: storedField(cbacValueSchemas.sex),
  tobacco: storedField(cbacValueSchemas.tobacco),
  alcoholDaily: storedField(cbacValueSchemas.alcoholDaily),
  waistCm: storedField(cbacValueSchemas.waistCm),
  exercise150: storedField(cbacValueSchemas.exercise150),
  familyHistory: storedField(cbacValueSchemas.familyHistory),
  symptoms: storedField(cbacValueSchemas.symptoms),
});
export type StoredCbacFields = z.infer<typeof StoredCbacFieldsSchema>;

/** Plain values used for scoring. */
export type CbacValues = { [K in CbacField]: CbacFields[K]['value'] };

/** Every statement about a field, so contradictions ("never smoked… smokes bidi") can be found. */
export const MentionSchema = z.object({
  field: CbacFieldSchema,
  value: z.string().max(40),
  sourceText: z.string().max(500),
});
export type Mention = z.infer<typeof MentionSchema>;

/** The JSON the LLM (or the rule extractor) must return. */
export const CbacLlmOutputSchema = z.object({
  language: DetectedLangSchema,
  name: fieldValue(z.string().max(80)),
  fields: CbacFieldsSchema,
  mentions: z.array(MentionSchema).max(40),
});
export type CbacLlmOutput = z.infer<typeof CbacLlmOutputSchema>;

export const ConflictSchema = z.object({
  field: CbacFieldSchema,
  options: z.array(z.object({ value: z.string(), sourceText: z.string() })).min(2),
});
export type Conflict = z.infer<typeof ConflictSchema>;

export const RangedFieldSchema = z.enum(['age', 'waistCm']);
export type RangedField = z.infer<typeof RangedFieldSchema>;
export const OutOfRangeSchema = z.object({
  field: RangedFieldSchema,
  heardValue: z.number(),
  min: z.number(),
  max: z.number(),
  sourceText: z.string().nullable(),
});
export type OutOfRange = z.infer<typeof OutOfRangeSchema>;

export const CbacScoreSchema = z.object({
  total: z.number().int(),
  refer: z.boolean(),
  complete: z.boolean(),
  breakdown: z.object({
    age: z.number().int(),
    tobacco: z.number().int(),
    alcoholDaily: z.number().int(),
    waistCm: z.number().int(),
    exercise150: z.number().int(),
    familyHistory: z.number().int(),
  }),
  unscored: z.array(CbacFieldSchema),
  symptomReferral: z.boolean(),
});
export type CbacScore = z.infer<typeof CbacScoreSchema>;

/** Why each field holds what it holds, for the "Explain" view. */
export const CBAC_TRACE_RULES = ['contradiction', 'out-of-range', 'prefilled', 'low-confidence', 'range-ok', 'phrase-list', 'llm'] as const;
export const CbacTraceRuleSchema = z.enum(CBAC_TRACE_RULES);
export type CbacTraceRule = z.infer<typeof CbacTraceRuleSchema>;
export const CbacTraceEntrySchema = z.object({
  field: CbacFieldSchema,
  rule: CbacTraceRuleSchema,
  confidence: ConfidenceSchema,
  sourceText: z.string().max(500).nullable(),
});
export type CbacTraceEntry = z.infer<typeof CbacTraceEntrySchema>;
