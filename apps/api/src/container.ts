import { createClient } from '@supabase/supabase-js';
import { indiaToday } from '@asha/shared';
import { OpenAiCompatibleLlm, RulesLlm, type LlmAdapter } from './adapters/llm';
import { ConsoleSms, Msg91Sms, type SmsAdapter } from './adapters/sms';
import { NoStt, NoTts, SarvamStt, SarvamTts } from './adapters/speech';
import { MemoryStorage, SupabaseStorage, type StorageAdapter } from './adapters/storage';
import { localIssuer, supabaseVerifier } from './auth';
import type { Config } from './config';
import type { Deps } from './deps';
import { MemoryRepo } from './repo/memory';
import { seedDemo } from './repo/seed';
import { SupabaseRepo } from './repo/supabase';
import type { Repo } from './repo/types';

/** Picks one implementation per adapter from env config. */
export async function createDeps(config: Config, publicBaseUrl = `http://localhost:${config.PORT}`): Promise<Deps> {
  const supabase = config.SUPABASE_URL && config.SUPABASE_SERVICE_ROLE_KEY
    ? createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false, autoRefreshToken: false } })
    : null;

  let repo: Repo;
  let storage: StorageAdapter;
  if (config.REPO === 'supabase') {
    repo = new SupabaseRepo(supabase!);
    storage = new SupabaseStorage(supabase!, config.SUPABASE_AUDIO_BUCKET);
  } else {
    const mem = new MemoryRepo();
    if (config.DEV_SEED) seedDemo(mem, indiaToday());
    repo = mem;
    storage = new MemoryStorage(publicBaseUrl);
  }

  const llm: LlmAdapter = config.LLM_PROVIDER === 'openai-compatible'
    ? new OpenAiCompatibleLlm({ baseUrl: config.LLM_BASE_URL!, apiKey: config.LLM_API_KEY!, model: config.LLM_MODEL!, authHeader: config.LLM_AUTH_HEADER })
    : new RulesLlm();
  const sms: SmsAdapter = config.SMS_PROVIDER === 'msg91'
    ? new Msg91Sms({ authKey: config.MSG91_AUTH_KEY!, templateId: config.MSG91_TEMPLATE_ID! })
    : new ConsoleSms();
  const stt = config.STT_PROVIDER === 'sarvam' ? new SarvamStt(config.SARVAM_API_KEY!) : new NoStt();
  const tts = config.TTS_PROVIDER === 'sarvam' ? new SarvamTts(config.SARVAM_API_KEY!) : new NoTts();

  if (config.AUTH_MODE === 'dev') {
    const devIssuer = await localIssuer();
    return { config, repo, storage, llm, sms, stt, tts, verifier: devIssuer.verifier, devIssuer };
  }
  return { config, repo, storage, llm, sms, stt, tts, verifier: supabaseVerifier(config.SUPABASE_URL!) };
}
