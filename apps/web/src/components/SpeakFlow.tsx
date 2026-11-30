import { useEffect, useRef, useState, type ReactNode } from 'react';
import { detectLanguageByScript, LANGS, message, parseYesNo, switchLangPrompt, word, type Lang } from '@asha/shared';
import { HttpError, TimeoutError } from '../lib/api';
import { ui } from '../lib/i18n';
import type { ListenResult } from '../lib/speech/stt';
import { isNoisy, useVoice } from '../lib/voice';
import { useApp } from '../state';
import { Btn, Prompt } from './ui';

export type SpeakPhase = 'idle' | 'listening' | 'extracting' | 'switchLang' | 'timeout' | 'typing' | 'error';

/**
 * The shared "speak → check → extract" behaviour of the CBAC and newborn screens:
 * noise re-prompt (then tap choices after 2 failures), one-time language switch,
 * 8 s timeout with Retry and typing fallback.
 */
export function useSpeakFlow(opts: {
  maxMs: number;
  extract(transcript: string, lang: Lang, audio: Blob | null): Promise<'done' | { switchTo: Lang }>;
  onTapFallback(audio: Blob | null): void;
}) {
  const { lang, setLang } = useApp();
  const voice = useVoice();
  const [phase, setPhase] = useState<SpeakPhase>('idle');
  const [transcript, setTranscript] = useState('');
  const [switchTarget, setSwitchTarget] = useState<Lang | null>(null);
  const failures = useRef(0);
  const askedSwitch = useRef(false);
  const last = useRef<{ text: string; audio: Blob | null }>({ text: '', audio: null });
  const optsRef = useRef(opts);
  optsRef.current = opts;

  const runExtract = async (text: string, l: Lang, audio: Blob | null) => {
    setPhase('extracting');
    try {
      const r = await optsRef.current.extract(text, l, audio);
      if (r !== 'done') await askSwitch(r.switchTo);
    } catch (e) {
      setPhase(e instanceof TimeoutError ? 'timeout' : e instanceof HttpError ? 'error' : 'timeout');
      if (e instanceof TimeoutError) void voice.say(message(l, 'timeout'), 'timeout', l);
    }
  };

  const askSwitch = async (target: Lang) => {
    askedSwitch.current = true;
    setSwitchTarget(target);
    setPhase('switchLang');
    await voice.say(switchLangPrompt(lang, target));
    const r = await voice.listen({ maxMs: 6000 });
    const yn = parseYesNo(r.transcript);
    if (yn) decideSwitch(target, yn === 'yes');
  };

  const decideSwitch = (target: Lang, yes: boolean) => {
    voice.cancel();
    setSwitchTarget(null);
    if (yes) {
      setLang(target);
      setTranscript('');
      setPhase('idle');
      setTimeout(() => void start(target), 0); // restart recognition in that language
    } else void runExtract(last.current.text, lang, last.current.audio);
  };

  const start = async (l: Lang = lang) => {
    setPhase('listening');
    setTranscript('');
    let r: ListenResult = await voice.listen({ lang: l, maxMs: optsRef.current.maxMs, silenceMs: 2000, record: true, onInterim: setTranscript });
    if (r.error === 'aborted') return setPhase((p) => (p === 'typing' ? 'typing' : 'idle'));
    while (isNoisy(r)) {
      failures.current += 1;
      if (failures.current >= 2) return optsRef.current.onTapFallback(r.audio);
      await voice.say(message(l, 'noise'), 'noise', l);
      r = await voice.listen({ lang: l, maxMs: optsRef.current.maxMs, silenceMs: 2000, record: true, onInterim: setTranscript });
      if (r.error === 'aborted') return setPhase((p) => (p === 'typing' ? 'typing' : 'idle'));
    }
    setTranscript(r.transcript);
    last.current = { text: r.transcript, audio: r.audio };
    const detected = detectLanguageByScript(r.transcript);
    if (!askedSwitch.current && detected && detected !== 'en' && detected !== l && (LANGS as readonly string[]).includes(detected)) {
      return askSwitch(detected);
    }
    await runExtract(r.transcript, l, r.audio);
  };

  const stop = () => voice.cancel();
  const retry = () => runExtract(last.current.text, lang, last.current.audio);
  const typed = (text: string) => {
    last.current = { text, audio: last.current.audio };
    setTranscript(text);
    void runExtract(text, lang, last.current.audio);
  };

  return { phase, setPhase, transcript, voice, start, stop, retry, typed, switchTarget, decideSwitch, askedSwitch, lastAudio: () => last.current.audio };
}

/** Timeout / error / typing / language-switch panels shared by both speak screens. */
export function SpeakPanels({ flow }: { flow: ReturnType<typeof useSpeakFlow> }) {
  const { lang } = useApp();
  const [typed, setTyped] = useState('');
  useEffect(() => setTyped(flow.transcript), [flow.transcript]);
  let body: ReactNode = null;
  if (flow.phase === 'switchLang' && flow.switchTarget) {
    const t = flow.switchTarget;
    body = (
      <div className="card stack">
        <Prompt s={switchLangPrompt(lang, t)} />
        <div className="row">
          <Btn s={{ text: word(lang, 'yes'), gloss: 'Yes' }} kind="primary" onClick={() => flow.decideSwitch(t, true)} testId="switch-yes" />
          <Btn s={{ text: word(lang, 'no'), gloss: 'No' }} onClick={() => flow.decideSwitch(t, false)} testId="switch-no" />
        </div>
      </div>
    );
  } else if (flow.phase === 'timeout' || flow.phase === 'error') {
    body = (
      <div className="card stack" role="alert">
        <Prompt s={flow.phase === 'timeout' ? message(lang, 'timeout') : ui(lang, 'error')} />
        <div className="row">
          <Btn s={ui(lang, 'retry')} kind="primary" onClick={() => void flow.retry()} testId="retry" />
          <Btn s={ui(lang, 'typeInstead')} onClick={() => flow.setPhase('typing')} testId="type-instead" />
        </div>
      </div>
    );
  } else if (flow.phase === 'typing') {
    body = (
      <div className="card stack">
        <textarea
          rows={4}
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder="Hold your Wispr Flow key and speak…"
          data-testid="typed"
          aria-label={ui(lang, 'typeInstead').gloss}
        />
        <Btn s={ui(lang, 'useTyped')} kind="primary" disabled={!typed.trim()} onClick={() => flow.typed(typed.trim())} testId="use-typed" />
      </div>
    );
  }
  return body;
}
