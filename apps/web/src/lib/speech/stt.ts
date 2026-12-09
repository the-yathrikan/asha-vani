import type { DetectedLang, Lang } from '@asha/shared';
import { API_URL, FAKE_SPEECH, RECORD_FIRST } from '../config';
import { startRecorder, type Recorder } from './recorder';
import { testHooks } from '../testHooks';

export interface ListenOptions {
  lang: Lang;
  /** Hard stop (15 s for the newborn note). */
  maxMs: number;
  /** Stop after this much silence once she has spoken (2 s). */
  silenceMs: number;
  /** Also capture audio for upload. */
  record: boolean;
  onInterim?: (text: string) => void;
  onLevel?: (level: number) => void;
  signal?: AbortSignal;
}

export interface ListenResult {
  transcript: string;
  /** Recogniser confidence; null when the engine gives none. */
  confidence: number | null;
  /** Whether this engine reports confidence at all (Web Speech does; missing/0 then counts as low). */
  confidenceReported: boolean;
  language: DetectedLang | null;
  audio: Blob | null;
  snrDb: number | null;
  error?: 'no-speech' | 'not-allowed' | 'unsupported' | 'network' | 'aborted';
}

/** Swappable speech-to-text: Web Speech, server /stt, or any other provider (e.g. Wispr Flow) with this shape. */
export interface SttAdapter {
  readonly name: string;
  listen(opts: ListenOptions): Promise<ListenResult>;
}

const LOCALE: Record<Lang, string> = { mr: 'mr-IN', hi: 'hi-IN', ml: 'ml-IN' };

type SR = {
  lang: string; continuous: boolean; interimResults: boolean; maxAlternatives: number;
  start(): void; stop(): void; abort(): void;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string; confidence: number } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
};
const SpeechRecognitionCtor = (): (new () => SR) | undefined =>
  (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;

const RECORD_FIRST_KEY = 'asha.recordFirst';

/** Chrome's Web Speech API, with MediaRecorder in parallel when the device allows both. */
export class WebSpeechStt implements SttAdapter {
  readonly name = 'web-speech';
  constructor(private readonly fallback: SttAdapter) {}

  async listen(opts: ListenOptions): Promise<ListenResult> {
    const Ctor = SpeechRecognitionCtor();
    if (!Ctor || ((RECORD_FIRST || localStorage.getItem(RECORD_FIRST_KEY) === '1') && navigator.onLine)) {
      return this.fallback.listen(opts);
    }
    let recorder: Recorder | null = null;
    let stopRequested = false;
    const rec = new Ctor();
    rec.lang = LOCALE[opts.lang];
    rec.continuous = true;
    rec.interimResults = true;
    rec.maxAlternatives = 1;

    let finalText = '';
    const confidences: number[] = [];
    let error: ListenResult['error'];
    let lastResultAt = 0;
    const stop = () => {
      if (stopRequested) return;
      stopRequested = true;
      try {
        rec.stop();
      } catch {
        /* already stopped */
      }
    };

    if (opts.record) {
      try {
        recorder = await startRecorder({ silenceMs: opts.silenceMs, onSilence: stop, onLevel: opts.onLevel });
      } catch {
        recorder = null; // mic busy or denied for recording: recognise only
      }
    }
    const done = new Promise<void>((resolve) => {
      rec.onresult = (e) => {
        lastResultAt = performance.now();
        let interim = '';
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const r = e.results[i]!;
          if (r.isFinal) {
            finalText = `${finalText} ${r[0].transcript}`.trim();
            confidences.push(r[0].confidence);
          } else interim += r[0].transcript;
        }
        opts.onInterim?.(`${finalText} ${interim}`.trim());
      };
      rec.onerror = (e) => {
        if (e.error === 'no-speech') error = 'no-speech';
        else if (e.error === 'not-allowed' || e.error === 'service-not-allowed') error = 'not-allowed';
        else if (e.error === 'audio-capture') {
          // This device cannot run recognition and recording together: record first, send to /stt.
          localStorage.setItem(RECORD_FIRST_KEY, '1');
          error = 'unsupported';
        } else if (e.error === 'network') error = 'network';
        else if (e.error === 'aborted') error = 'aborted';
      };
      rec.onend = () => resolve();
    });
    const silenceTimer = setInterval(() => {
      if (lastResultAt && performance.now() - lastResultAt > opts.silenceMs) stop();
    }, 200);
    const maxTimer = setTimeout(stop, opts.maxMs);
    opts.signal?.addEventListener('abort', stop);
    rec.start();
    await done;
    clearInterval(silenceTimer);
    clearTimeout(maxTimer);
    const recorded = recorder ? await recorder.stop() : { blob: null, snrDb: null };
    if (error === 'unsupported' && !finalText) return this.fallback.listen(opts);
    const confidence = confidences.length ? confidences.reduce((a, b) => a + b, 0) / confidences.length : 0;
    return { transcript: finalText, confidence, confidenceReported: true, language: null, audio: recorded.blob, snrDb: recorded.snrDb, error };
  }
}

/** Record first, then send to the server STT adapter (used when Web Speech is missing or fails). */
export class ServerStt implements SttAdapter {
  readonly name = 'server';
  constructor(private readonly getToken: () => string | null) {}
  async listen(opts: ListenOptions): Promise<ListenResult> {
    let stop!: () => void;
    const stopped = new Promise<void>((r) => (stop = r));
    let recorder: Recorder;
    try {
      recorder = await startRecorder({ silenceMs: opts.silenceMs, onSilence: () => stop(), onLevel: opts.onLevel });
    } catch {
      return { transcript: '', confidence: null, confidenceReported: false, language: null, audio: null, snrDb: null, error: 'not-allowed' };
    }
    const t = setTimeout(() => stop(), opts.maxMs);
    opts.signal?.addEventListener('abort', () => stop());
    await stopped;
    clearTimeout(t);
    const { blob, snrDb } = await recorder.stop();
    if (!blob || !navigator.onLine) return { transcript: '', confidence: null, confidenceReported: false, language: null, audio: blob, snrDb, error: 'network' };
    try {
      const res = await fetch(`${API_URL}/stt?lang=${opts.lang}`, {
        method: 'POST',
        headers: { 'content-type': blob.type.split(';')[0]!, authorization: `Bearer ${this.getToken() ?? ''}`, 'idempotency-key': crypto.randomUUID() },
        body: blob,
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) throw new Error(String(res.status));
      const r = (await res.json()) as { transcript: string; confidence: number | null; language: DetectedLang | null };
      opts.onInterim?.(r.transcript);
      return { transcript: r.transcript, confidence: r.confidence, confidenceReported: r.confidence !== null, language: r.language, audio: blob, snrDb };
    } catch {
      return { transcript: '', confidence: null, confidenceReported: false, language: null, audio: blob, snrDb, error: 'network' };
    }
  }
}

/** Scripted speech for end-to-end tests: the test calls window.__ashaTest.say("…"). */
export class FakeStt implements SttAdapter {
  readonly name = 'fake';
  async listen(opts: ListenOptions): Promise<ListenResult> {
    const utterance = await testHooks.nextUtterance(opts.signal);
    if (!utterance) return { transcript: '', confidence: 0, confidenceReported: true, language: null, audio: null, snrDb: null, error: 'aborted' };
    const words = utterance.text.split(' ');
    for (let i = 1; i <= words.length; i++) {
      opts.onInterim?.(words.slice(0, i).join(' '));
      await new Promise((r) => setTimeout(r, 30));
    }
    return {
      transcript: utterance.text,
      confidence: utterance.confidence,
      confidenceReported: true,
      language: null,
      audio: opts.record ? new Blob([new Uint8Array(64)], { type: 'audio/webm' }) : null,
      snrDb: utterance.snrDb,
    };
  }
}

let adapter: SttAdapter | null = null;
export function getStt(getToken: () => string | null): SttAdapter {
  adapter ??= FAKE_SPEECH ? new FakeStt() : new WebSpeechStt(new ServerStt(getToken));
  return adapter;
}
