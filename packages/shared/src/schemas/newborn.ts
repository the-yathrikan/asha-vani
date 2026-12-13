import { z } from 'zod';
import { ConfidenceSchema, DetectedLangSchema } from './common';

export const DANGER_SIGNS = [
  'notFeeding',
  'cold',
  'fever',
  'fastBreathing',
  'chestIndrawing',
  'convulsions',
  'lethargic',
  'jaundice',
  'cordInfection',
  'vomiting',
  'diarrhoeaBlood',
  'skinPustules',
  'bleeding',
] as const;
export const DangerSignSchema = z.enum(DANGER_SIGNS);
export type DangerSign = z.infer<typeof DangerSignSchema>;

/** Checks every newborn visit should cover; unmentioned ones are listed on screen 6. */
export const NEWBORN_CHECKS = ['temperature', 'feeding', 'breathing', 'cord'] as const;
export const NewbornCheckSchema = z.enum(NEWBORN_CHECKS);
export type NewbornCheck = z.infer<typeof NewbornCheckSchema>;

export const VISIT_DAYS = [1, 3, 7, 14, 21, 28, 42] as const;
export const VisitDaySchema = z.union([
  z.literal(1), z.literal(3), z.literal(7), z.literal(14), z.literal(21), z.literal(28), z.literal(42),
]);
export type VisitDay = z.infer<typeof VisitDaySchema>;

export const NewbornLlmOutputSchema = z.object({
  language: DetectedLangSchema,
  dangerSigns: z
    .array(z.object({ sign: DangerSignSchema, sourceText: z.string().max(500), confidence: ConfidenceSchema }))
    .max(DANGER_SIGNS.length),
  mentionedChecks: z.array(NewbornCheckSchema).max(NEWBORN_CHECKS.length),
  note: z.string().max(1000),
});
export type NewbornLlmOutput = z.infer<typeof NewbornLlmOutputSchema>;

export const CertaintySchema = z.enum(['matched', 'uncertain']);
export type Certainty = z.infer<typeof CertaintySchema>;

export const DetectedDangerSchema = z.object({
  sign: DangerSignSchema,
  sourceText: z.string(),
  certainty: CertaintySchema,
  needsConfirmation: z.boolean(),
  source: z.enum(['phrase', 'llm', 'both']),
});
export type DetectedDanger = z.infer<typeof DetectedDangerSchema>;

/** Which matcher found each danger sign, and how sure it was, for the "Explain" view. */
export const NewbornTraceRuleSchema = z.enum(['phrase-list', 'llm', 'phrase-list+llm']);
export type NewbornTraceRule = z.infer<typeof NewbornTraceRuleSchema>;
export const NewbornTraceEntrySchema = z.object({ sign: DangerSignSchema, rule: NewbornTraceRuleSchema, confidence: ConfidenceSchema });
export type NewbornTraceEntry = z.infer<typeof NewbornTraceEntrySchema>;
