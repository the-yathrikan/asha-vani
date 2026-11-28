import { z } from 'zod';

/** Languages an ASHA can choose as her setting. */
export const LangSchema = z.enum(['mr', 'hi', 'ml']);
export type Lang = z.infer<typeof LangSchema>;
export const LANGS: readonly Lang[] = LangSchema.options;

/** Languages we may detect in a transcript ("en" = only Latin / English words). */
export const DetectedLangSchema = z.enum(['mr', 'hi', 'ml', 'en']);
export type DetectedLang = z.infer<typeof DetectedLangSchema>;

export const ConfidenceSchema = z.number().min(0).max(1);
export const UuidSchema = z.string().uuid();
export const IsoDateTimeSchema = z.string().datetime({ offset: true });
export const IsoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

/** A value extracted from speech: what we think it is, the words it came from, and how sure we are. */
export const fieldValue = <T extends z.ZodTypeAny>(value: T) =>
  z.object({
    value: value.nullable(),
    sourceText: z.string().max(500).nullable(),
    confidence: ConfidenceSchema,
  });

export const EditViaSchema = z.enum(['voice', 'tap', 'typed', 'sync']);
export type EditVia = z.infer<typeof EditViaSchema>;
export const EditSchema = z.object({
  from: z.unknown(),
  to: z.unknown(),
  at: IsoDateTimeSchema,
  via: EditViaSchema,
});
export type Edit = z.infer<typeof EditSchema>;

/** A field as persisted: extraction result plus the history of her edits. */
export const storedField = <T extends z.ZodTypeAny>(value: T) =>
  fieldValue(value).extend({ edits: z.array(EditSchema).max(50) });

/** The single error shape returned by every API route. */
export const ApiErrorSchema = z.object({
  code: z.string(),
  message: z.string(),
  field: z.string().optional(),
});
export type ApiError = z.infer<typeof ApiErrorSchema>;

export const RoleSchema = z.enum(['asha', 'anm']);
export type Role = z.infer<typeof RoleSchema>;

export const SexSchema = z.enum(['male', 'female']);
export type Sex = z.infer<typeof SexSchema>;
