import { z } from 'zod';

const bool = z.enum(['true', 'false']).transform((v) => v === 'true');
const emptyToUndefined = (v: unknown) => (typeof v === 'string' && v.trim() === '' ? undefined : v);
const optStr = z.preprocess(emptyToUndefined, z.string().optional());
const optUrl = z.preprocess(emptyToUndefined, z.string().url().optional());

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().default(8080),
    HOST: z.string().default('0.0.0.0'),
    LOG_LEVEL: z.string().default('info'),
    CORS_ORIGINS: z.string().default('http://localhost:5173,http://localhost:4173'),
    APP_VERSION: z.string().default('0.1.0'),

    /** supabase = verify Supabase JWTs via JWKS; dev = local keys + /dev/login (never in production). */
    AUTH_MODE: z.enum(['supabase', 'dev']).default('supabase'),
    /** memory = seeded in-process store (dev/tests); supabase = Postgres via service role. */
    REPO: z.enum(['memory', 'supabase']).default('supabase'),
    SUPABASE_URL: optUrl,
    SUPABASE_SERVICE_ROLE_KEY: optStr,
    SUPABASE_AUDIO_BUCKET: z.string().default('audio'),

    LLM_PROVIDER: z.enum(['rules', 'openai-compatible']).default('rules'),
    /** Must be an India-region endpoint (e.g. Sarvam, Azure OpenAI Central India, Vertex AI asia-south1). */
    LLM_BASE_URL: optUrl,
    LLM_API_KEY: optStr,
    LLM_AUTH_HEADER: z.string().default('authorization'),
    LLM_MODEL: optStr,
    LLM_TIMEOUT_MS: z.coerce.number().int().default(6000),

    SMS_PROVIDER: z.enum(['console', 'msg91']).default('console'),
    MSG91_AUTH_KEY: optStr,
    MSG91_TEMPLATE_ID: optStr,
    MSG91_SENDER_ID: optStr,
    SMS_DLR_TOKEN: optStr,

    STT_PROVIDER: z.enum(['none', 'sarvam']).default('none'),
    TTS_PROVIDER: z.enum(['none', 'sarvam']).default('none'),
    SARVAM_API_KEY: optStr,

    RATE_LIMIT_PER_MIN: z.coerce.number().int().default(120),
    AUDIO_RETENTION_DAYS: z.coerce.number().int().default(30),
    DEV_SEED: bool.default('true'),
  })
  .superRefine((e, ctx) => {
    const need = (cond: boolean, key: string, why: string) => {
      if (cond) ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message: why });
    };
    need(e.NODE_ENV === 'production' && e.AUTH_MODE === 'dev', 'AUTH_MODE', 'dev auth is not allowed in production');
    need(e.NODE_ENV === 'production' && e.REPO === 'memory', 'REPO', 'memory repo is not allowed in production');
    need((e.AUTH_MODE === 'supabase' || e.REPO === 'supabase') && !e.SUPABASE_URL, 'SUPABASE_URL', 'required');
    need(e.REPO === 'supabase' && !e.SUPABASE_SERVICE_ROLE_KEY, 'SUPABASE_SERVICE_ROLE_KEY', 'required');
    need(e.LLM_PROVIDER === 'openai-compatible' && !(e.LLM_BASE_URL && e.LLM_API_KEY && e.LLM_MODEL), 'LLM_BASE_URL', 'LLM_BASE_URL, LLM_API_KEY and LLM_MODEL are required');
    need(e.SMS_PROVIDER === 'msg91' && !(e.MSG91_AUTH_KEY && e.MSG91_TEMPLATE_ID), 'MSG91_AUTH_KEY', 'MSG91_AUTH_KEY and MSG91_TEMPLATE_ID are required');
    need((e.STT_PROVIDER === 'sarvam' || e.TTS_PROVIDER === 'sarvam') && !e.SARVAM_API_KEY, 'SARVAM_API_KEY', 'required');
  });

export type Config = z.infer<typeof EnvSchema>;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const parsed = EnvSchema.safeParse(env);
  if (!parsed.success) {
    const msg = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ');
    throw new Error(`Invalid configuration: ${msg}`);
  }
  return parsed.data;
}
