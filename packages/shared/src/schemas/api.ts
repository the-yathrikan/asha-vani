import { z } from 'zod';
import { DetectedLangSchema, IsoDateSchema, IsoDateTimeSchema, LangSchema, RoleSchema, SexSchema, UuidSchema, fieldValue } from './common';
import { CbacFieldSchema, CbacFieldsSchema, CbacScoreSchema, CbacTraceEntrySchema, ConflictSchema, OutOfRangeSchema, StoredCbacFieldsSchema } from './cbac';
import { DangerSignSchema, DetectedDangerSchema, NewbornCheckSchema, NewbornTraceEntrySchema, VisitDaySchema } from './newborn';

export const IDEMPOTENCY_HEADER = 'idempotency-key';

export const LanguageInfoSchema = z.object({
  detected: DetectedLangSchema.nullable(),
  script: z.enum(['devanagari', 'malayalam', 'latin']).nullable(),
  llm: DetectedLangSchema.nullable(),
  differsFromSetting: z.boolean(),
});

/* ---------- /extract/cbac ---------- */
export const ExtractCbacRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(4000),
  lang: LangSchema,
  mode: z.enum(['initial', 'correction']).default('initial'),
  currentForm: CbacFieldsSchema.optional(),
  beneficiaryId: UuidSchema.optional(),
  /** Sex prefilled from the beneficiary record. */
  sex: SexSchema.optional(),
});
export type ExtractCbacRequest = z.input<typeof ExtractCbacRequestSchema>;

export const ExtractCbacResponseSchema = z.object({
  name: fieldValue(z.string()),
  fields: CbacFieldsSchema,
  conflicts: z.array(ConflictSchema),
  outOfRange: z.array(OutOfRangeSchema),
  missing: z.array(CbacFieldSchema),
  lowConfidence: z.array(CbacFieldSchema),
  changed: z.array(CbacFieldSchema),
  score: CbacScoreSchema,
  language: LanguageInfoSchema,
  /** Which check decided each field (absent from servers older than the "Explain" view). */
  trace: z.array(CbacTraceEntrySchema).optional(),
});
export type ExtractCbacResponse = z.infer<typeof ExtractCbacResponseSchema>;

/* ---------- /extract/newborn ---------- */
export const ExtractNewbornRequestSchema = z.object({
  transcript: z.string().trim().min(1).max(4000),
  lang: LangSchema,
  beneficiaryId: UuidSchema.optional(),
});
export type ExtractNewbornRequest = z.infer<typeof ExtractNewbornRequestSchema>;

export const ExtractNewbornResponseSchema = z.object({
  dangerSigns: z.array(DetectedDangerSchema),
  mentionedChecks: z.array(NewbornCheckSchema),
  unmentionedChecks: z.array(NewbornCheckSchema),
  note: z.string(),
  language: LanguageInfoSchema,
  phraseListVersion: z.string(),
  /** Which matcher found each danger sign (absent from servers older than the "Explain" view). */
  trace: z.array(NewbornTraceEntrySchema).optional(),
});
export type ExtractNewbornResponse = z.infer<typeof ExtractNewbornResponseSchema>;

/* ---------- /cbac ---------- */
export const SubmitCbacRequestSchema = z.object({
  beneficiaryId: UuidSchema,
  lang: LangSchema,
  fields: StoredCbacFieldsSchema,
  transcript: z.string().max(8000),
  audioPath: z.string().max(300).nullable(),
  clientScore: z.number().int().min(0).max(20),
  capturedAt: IsoDateTimeSchema,
  offline: z.boolean(),
});
export type SubmitCbacRequest = z.infer<typeof SubmitCbacRequestSchema>;

export const SubmitCbacResponseSchema = z.object({
  id: UuidSchema,
  score: CbacScoreSchema,
  refer: z.boolean(),
  scoreMismatch: z.boolean(),
  status: z.literal('submitted'),
});
export type SubmitCbacResponse = z.infer<typeof SubmitCbacResponseSchema>;

/* ---------- /visits ---------- */
export const VisitDangerSchema = z.object({
  sign: DangerSignSchema,
  sourceText: z.string().max(500),
  certainty: z.enum(['matched', 'uncertain']),
  /** Her answer for uncertain signs; matched signs are true. */
  confirmed: z.boolean(),
});

export const SubmitVisitRequestSchema = z.object({
  beneficiaryId: UuidSchema,
  visitDay: VisitDaySchema,
  lang: LangSchema,
  transcript: z.string().max(8000),
  note: z.string().max(2000),
  audioPath: z.string().max(300).nullable(),
  dangerSigns: z.array(VisitDangerSchema).max(20),
  mentionedChecks: z.array(NewbornCheckSchema),
  unmentionedChecks: z.array(NewbornCheckSchema),
  capturedAt: IsoDateTimeSchema,
  offline: z.boolean(),
});
export type SubmitVisitRequest = z.infer<typeof SubmitVisitRequestSchema>;

export const SubmitVisitResponseSchema = z.object({ id: UuidSchema, status: z.literal('submitted') });

/* ---------- /alerts ---------- */
export const CreateAlertRequestSchema = z.object({
  beneficiaryId: UuidSchema,
  visitDay: VisitDaySchema.nullable(),
  dangerSigns: z.array(DangerSignSchema).min(1).max(20),
  audioPath: z.string().max(300).nullable(),
});
export type CreateAlertRequest = z.infer<typeof CreateAlertRequestSchema>;

export const AlertStatusSchema = z.enum(['queued', 'sent', 'delivered', 'failed']);
export type AlertStatus = z.infer<typeof AlertStatusSchema>;
export const CreateAlertResponseSchema = z.object({
  id: UuidSchema,
  status: AlertStatusSchema,
  smsText: z.string(),
});
export type CreateAlertResponse = z.infer<typeof CreateAlertResponseSchema>;

export const AlertItemSchema = z.object({
  id: UuidSchema,
  beneficiaryId: UuidSchema,
  beneficiaryName: z.string(),
  householdNo: z.string(),
  toPhone: z.string(),
  dangerSigns: z.array(DangerSignSchema),
  smsText: z.string(),
  status: AlertStatusSchema,
  audioUrl: z.string().url().nullable(),
  createdAt: IsoDateTimeSchema,
});
export type AlertItem = z.infer<typeof AlertItemSchema>;
export const AlertsResponseSchema = z.object({ alerts: z.array(AlertItemSchema) });
export type AlertsResponse = z.infer<typeof AlertsResponseSchema>;

/* ---------- /audio/upload-url ---------- */
export const AudioUploadRequestSchema = z.object({
  kind: z.enum(['cbac', 'newborn']),
  contentType: z.enum(['audio/webm', 'audio/ogg', 'audio/mp4', 'audio/wav']),
  bytes: z.number().int().positive().max(5_000_000),
});
export const AudioUploadResponseSchema = z.object({
  path: z.string(),
  uploadUrl: z.string().url(),
  expiresAt: IsoDateTimeSchema,
});

/* ---------- /beneficiaries/match, /due-today, /me ---------- */
export const BeneficiarySchema = z.object({
  id: UuidSchema,
  name: z.string(),
  householdNo: z.string(),
  sex: SexSchema,
  dob: IsoDateSchema,
});
export type Beneficiary = z.infer<typeof BeneficiarySchema>;

/* ---------- POST /beneficiaries: someone not yet on her list. The client picks the id so it works offline. ---------- */
export const CreateBeneficiaryRequestSchema = z.object({
  id: UuidSchema,
  name: z.string().trim().min(1).max(80),
  householdNo: z.string().trim().max(20),
  sex: SexSchema,
  dob: IsoDateSchema,
});
export type CreateBeneficiaryRequest = z.infer<typeof CreateBeneficiaryRequestSchema>;

export const MatchQuerySchema = z.object({ q: z.string().trim().min(1).max(80) });
export const MatchResponseSchema = z.object({
  matches: z.array(BeneficiarySchema.extend({ score: z.number() })).max(3),
});
export type MatchResponse = z.infer<typeof MatchResponseSchema>;

export const NewbornsResponseSchema = z.object({
  beneficiaries: z.array(BeneficiarySchema),
});
export type NewbornsResponse = z.infer<typeof NewbornsResponseSchema>;

export const DueItemSchema = z.object({
  beneficiary: BeneficiarySchema,
  kind: z.enum(['cbac', 'newborn']),
  visitDay: VisitDaySchema.nullable(),
  status: z.enum(['due', 'submitted']),
});
export type DueItem = z.infer<typeof DueItemSchema>;
export const DueTodayResponseSchema = z.object({ date: IsoDateSchema, items: z.array(DueItemSchema) });
export type DueTodayResponse = z.infer<typeof DueTodayResponseSchema>;

export const MeResponseSchema = z.object({
  userId: UuidSchema,
  role: RoleSchema,
  name: z.string(),
  lang: LangSchema,
  anmPhone: z.string().nullable(),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

/* ---------- /stt, /tts ---------- */
export const SttQuerySchema = z.object({ lang: LangSchema });
export const SttResponseSchema = z.object({ transcript: z.string(), confidence: z.number().min(0).max(1).nullable(), language: DetectedLangSchema.nullable() });
export const TtsRequestSchema = z.object({ text: z.string().min(1).max(1000), lang: LangSchema, rate: z.number().min(0.5).max(2).default(1) });
export const TtsResponseSchema = z.object({ audioBase64: z.string(), mime: z.string() });

export const HealthResponseSchema = z.object({ ok: z.literal(true), version: z.string() });
