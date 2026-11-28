import { useCallback, useRef, useState } from 'react';
import { isLowSpeechConfidence, type Lang, type Spoken } from '@asha/shared';
import { useApp } from '../state';
import { getToken } from './api';
import { getStt, type ListenOptions, type ListenResult } from './speech/stt';
import { speak, stopSpeaking } from './speech/tts';

export const MIN_SNR_DB = 10;

/** Too noisy to trust: no words, low signal-to-noise, or low recogniser confidence (missing/0 counts as low). */
export function isNoisy(r: ListenResult): boolean {
  if (r.error === 'aborted') return false;
  if (!r.transcript.trim() || r.error === 'no-speech') return true;
  if (r.snrDb !== null && r.snrDb < MIN_SNR_DB) return true;
  return r.confidenceReported && isLowSpeechConfidence(r.confidence);
}

export function useVoice() {
  const { lang, rate } = useApp();
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState('');
  const [level, setLevel] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    stopSpeaking();
  }, []);

  const listen = useCallback(
    async (opts: Partial<ListenOptions> & { lang?: Lang } = {}): Promise<ListenResult> => {
      abortRef.current?.abort();
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setListening(true);
      setInterim('');
      try {
        return await getStt(getToken).listen({
          lang, maxMs: 12_000, silenceMs: 2000, record: false, onInterim: setInterim, onLevel: setLevel, signal: ctrl.signal, ...opts,
        });
      } finally {
        setListening(false);
        setLevel(0);
      }
    },
    [lang],
  );

  const say = useCallback((s: Spoken, key?: string, l: Lang = lang) => speak(s, l, rate, key), [lang, rate]);
  return { listen, say, cancel, listening, interim, level, setInterim };
}
