import type { DetectedLang, Lang } from './schemas/common';
import { tokens } from './text';

const MARATHI_MARKERS = new Set(['आहे', 'आहेत', 'नाही', 'आणि', 'बाळ', 'बाळाचे', 'बाळाला', 'लागतात', 'करत', 'होते', 'मी', 'त्याला', 'तिला', 'काय', 'पण', 'ओढत', 'नीट', 'दररोज', 'कधी', 'हो', 'बरोबर', 'वय', 'कंबर', 'वडील', 'आई']);
const HINDI_MARKERS = new Set(['है', 'हैं', 'नहीं', 'और', 'बच्चा', 'बच्चे', 'करता', 'करती', 'था', 'थी', 'क्या', 'लेकिन', 'में', 'को', 'की', 'का', 'सही', 'हां', 'उम्र', 'कमर', 'पिता', 'माता', 'रहा', 'रही']);

export type Script = 'devanagari' | 'malayalam' | 'latin';

export function dominantScript(text: string): Script | null {
  let deva = 0;
  let ml = 0;
  let latin = 0;
  for (const ch of text) {
    if (/[ऀ-ॿ]/.test(ch)) deva++;
    else if (/[ഀ-ൿ]/.test(ch)) ml++;
    else if (/[a-zA-Z]/.test(ch)) latin++;
  }
  if (deva === 0 && ml === 0 && latin === 0) return null;
  if (ml >= deva && ml >= latin) return 'malayalam';
  if (deva >= latin) return 'devanagari';
  return 'latin';
}

/** Marathi vs Hindi by function words; null when it cannot tell. */
export function guessDevanagariLang(text: string): 'mr' | 'hi' | null {
  let mr = 0;
  let hi = 0;
  for (const t of tokens(text)) {
    if (MARATHI_MARKERS.has(t)) mr++;
    if (HINDI_MARKERS.has(t)) hi++;
  }
  if (mr === hi) return null;
  return mr > hi ? 'mr' : 'hi';
}

/** Script-only guess, used on the client before the server answers. */
export function detectLanguageByScript(text: string): DetectedLang | null {
  const script = dominantScript(text);
  if (script === 'malayalam') return 'ml';
  if (script === 'latin') return 'en';
  if (script === 'devanagari') return guessDevanagariLang(text);
  return null;
}

export interface LanguageResolution {
  detected: DetectedLang | null;
  script: Script | null;
  llm: DetectedLang | null;
  /** True when we should ask once "Switch to Hindi?". English-only speech never triggers it. */
  differsFromSetting: boolean;
}

/**
 * Script decides between Malayalam and Devanagari; within Devanagari the LLM's
 * language field wins over function-word counting; Latin-only means code-mixed English.
 */
export function resolveLanguage(text: string, setting: Lang, llm: DetectedLang | null): LanguageResolution {
  const script = dominantScript(text);
  let detected: DetectedLang | null;
  if (script === 'malayalam') detected = 'ml';
  else if (script === 'devanagari') detected = llm === 'mr' || llm === 'hi' ? llm : guessDevanagariLang(text);
  else if (script === 'latin') detected = llm && llm !== 'en' ? llm : 'en';
  else detected = llm;
  const differsFromSetting = detected !== null && detected !== 'en' && detected !== setting;
  return { detected, script, llm, differsFromSetting };
}
