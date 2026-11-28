import type { DetectedLang, Lang } from '@asha/shared';
import { AppError } from '../errors';

const LOCALE: Record<Lang, string> = { mr: 'mr-IN', hi: 'hi-IN', ml: 'ml-IN' };

export interface SttResult {
  transcript: string;
  confidence: number | null;
  language: DetectedLang | null;
}
export interface SttAdapter {
  readonly name: string;
  transcribe(audio: Buffer, mime: string, lang: Lang, signal: AbortSignal): Promise<SttResult>;
}
export interface TtsAdapter {
  readonly name: string;
  synthesize(text: string, lang: Lang, rate: number, signal: AbortSignal): Promise<{ audio: Buffer; mime: string }>;
}

const unavailable = () => new AppError(501, 'NOT_CONFIGURED', 'This speech service is not configured');

export class NoStt implements SttAdapter {
  readonly name = 'none';
  async transcribe(): Promise<SttResult> {
    throw unavailable();
  }
}
export class NoTts implements TtsAdapter {
  readonly name = 'none';
  async synthesize(): Promise<{ audio: Buffer; mime: string }> {
    throw unavailable();
  }
}

/** Sarvam AI (Indian provider) speech-to-text. */
export class SarvamStt implements SttAdapter {
  readonly name = 'sarvam';
  constructor(private readonly apiKey: string, private readonly fetchImpl: typeof fetch = fetch) {}
  async transcribe(audio: Buffer, mime: string, lang: Lang, signal: AbortSignal): Promise<SttResult> {
    const form = new FormData();
    form.append('file', new Blob([new Uint8Array(audio)], { type: mime }), 'audio');
    form.append('language_code', LOCALE[lang]);
    const res = await this.fetchImpl('https://api.sarvam.ai/speech-to-text', {
      method: 'POST', signal, headers: { 'api-subscription-key': this.apiKey }, body: form,
    });
    if (!res.ok) throw new AppError(502, 'STT_FAILED', `Speech service error ${res.status}`);
    const body = (await res.json()) as { transcript?: string; language_code?: string };
    const code = body.language_code?.slice(0, 2);
    return {
      transcript: body.transcript ?? '',
      confidence: null,
      language: code === 'mr' || code === 'hi' || code === 'ml' || code === 'en' ? code : null,
    };
  }
}

export class SarvamTts implements TtsAdapter {
  readonly name = 'sarvam';
  constructor(private readonly apiKey: string, private readonly fetchImpl: typeof fetch = fetch) {}
  async synthesize(text: string, lang: Lang, rate: number, signal: AbortSignal): Promise<{ audio: Buffer; mime: string }> {
    const res = await this.fetchImpl('https://api.sarvam.ai/text-to-speech', {
      method: 'POST',
      signal,
      headers: { 'api-subscription-key': this.apiKey, 'content-type': 'application/json' },
      body: JSON.stringify({ text, target_language_code: LOCALE[lang], pace: rate }),
    });
    if (!res.ok) throw new AppError(502, 'TTS_FAILED', `Speech service error ${res.status}`);
    const body = (await res.json()) as { audios?: string[] };
    return { audio: Buffer.from(body.audios?.[0] ?? '', 'base64'), mime: 'audio/wav' };
  }
}
