import type { Lang, Spoken } from '@asha/shared';
import { api } from '../api';
import { FAKE_SPEECH } from '../config';
import { testHooks } from '../testHooks';

const LOCALE: Record<Lang, string> = { mr: 'mr-IN', hi: 'hi-IN', ml: 'ml-IN' };

let manifest: Record<string, string> | null = null;
async function prerecorded(lang: Lang, key: string | undefined): Promise<string | null> {
  if (!key) return null;
  manifest ??= await fetch('/prompts/manifest.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return manifest?.[`${lang}/${key}`] ?? null;
}

function playUrl(url: string, rate: number): Promise<void> {
  return new Promise((resolve) => {
    const a = new Audio(url);
    a.playbackRate = rate;
    a.onended = () => resolve();
    a.onerror = () => resolve();
    a.play().catch(() => resolve());
  });
}

function deviceVoice(lang: Lang): SpeechSynthesisVoice | null {
  if (!('speechSynthesis' in window)) return null;
  return speechSynthesis.getVoices().find((v) => v.lang.replace('_', '-').startsWith(LOCALE[lang])) ?? null;
}

let current: { cancel(): void } | null = null;
export function stopSpeaking() {
  current?.cancel();
  current = null;
}

/**
 * Says a prompt aloud: pre-recorded audio for fixed prompts, else an on-device voice,
 * else server TTS, else nothing (the text and English gloss are always on screen).
 */
export async function speak(s: Spoken, lang: Lang, rate: number, key?: string): Promise<void> {
  stopSpeaking();
  if (FAKE_SPEECH) {
    testHooks.spoken.push({ ...s, lang });
    return;
  }
  const url = await prerecorded(lang, key);
  if (url) return playUrl(url, rate);
  const voice = deviceVoice(lang);
  if (voice) {
    return new Promise((resolve) => {
      const u = new SpeechSynthesisUtterance(s.text);
      u.voice = voice;
      u.lang = voice.lang;
      u.rate = rate;
      const safety = setTimeout(resolve, 2000 + (s.text.length * 140) / rate);
      u.onend = u.onerror = () => {
        clearTimeout(safety);
        resolve();
      };
      current = { cancel: () => speechSynthesis.cancel() };
      speechSynthesis.speak(u);
    });
  }
  try {
    const r = await api<{ audioBase64: string; mime: string }>('/tts', { body: { text: s.text, lang, rate: 1 }, timeoutMs: 5000 });
    return playUrl(`data:${r.mime};base64,${r.audioBase64}`, rate);
  } catch {
    return; // no voice available: the prompt stays on screen as text
  }
}
