import type { LlmAdapter } from './adapters/llm';
import type { SmsAdapter } from './adapters/sms';
import type { SttAdapter, TtsAdapter } from './adapters/speech';
import type { StorageAdapter } from './adapters/storage';
import type { LocalIssuer, TokenVerifier } from './auth';
import type { Config } from './config';
import type { Repo } from './repo/types';

export interface Deps {
  config: Config;
  repo: Repo;
  llm: LlmAdapter;
  sms: SmsAdapter;
  stt: SttAdapter;
  tts: TtsAdapter;
  storage: StorageAdapter;
  verifier: TokenVerifier;
  /** Only in AUTH_MODE=dev: issues tokens for /dev/login. */
  devIssuer?: LocalIssuer;
  /** Background SMS retry delays (tests pass []). */
  smsBackoffMs?: readonly number[];
  now?: () => Date;
}
