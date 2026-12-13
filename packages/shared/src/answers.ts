import type { Sex } from './schemas/common';
import type { Tobacco } from './schemas/cbac';
import { containsPhrase, containsStem, hasNegation, normalizeText, toAsciiDigits, tokens } from './text';

const YES = new Set([
  'yes', 'yeah', 'yep', 'sure', 'definitely', 'haan', 'han', 'ho', 'hoy', 'हो', 'होय', 'हां', 'हाँ', 'जी', 'जरूर', 'ज़रूर', 'बिल्कुल', 'नक्की', 'नक्कीच',
  'അതെ', 'ഉണ്ട്', 'ഉവ്വ്', 'ആണ്', 'ശരി', 'തീർച്ചയായും',
]);
const NO = new Set(['no', 'nope', 'nahi', 'nai', 'नाही', 'नाय', 'नको', 'नहीं', 'नही', 'ना', 'ഇല്ല', 'അല്ല', 'വേണ്ട']);

/** "हो" / "नाही" / "हाँ" / "ഇല്ല"… → yes / no; null when unclear or both. */
export function parseYesNo(text: string): 'yes' | 'no' | null {
  const ts = tokens(text);
  const yes = ts.some((t) => YES.has(t));
  const no = ts.some((t) => NO.has(t) || t.endsWith('ില്ല'));
  if (yes === no) return null;
  return yes ? 'yes' : 'no';
}

/** How many leading characters two words share. */
function commonStart(a: string, b: string): number {
  let i = 0;
  while (i < a.length && i < b.length && a[i] === b[i]) i++;
  return i;
}

/**
 * A yes/no answer as people give it: "ഉണ്ട്" / "नाही", a negated verb ("കഴിക്കില്ല", "पीत नाही") = no,
 * or the question's own word said back ("…കഴിക്കുമോ?" → "കഴിക്കും", "…पितात का?" → "पितात") = yes.
 * `exclude` (her name, the person's name) never counts as an echo.
 */
export function parseYesNoAnswer(text: string, question: string, exclude: readonly string[] = []): 'yes' | 'no' | null {
  const yn = parseYesNo(text);
  if (yn) return yn;
  const ts = tokens(text);
  if (ts.some((t) => YES.has(t))) return null; // said both: ask again
  if (hasNegation(text)) return 'no';
  const skip = new Set(exclude.flatMap((e) => tokens(e)));
  const qs = tokens(question).filter((w) => w.length >= 3 && !skip.has(w));
  const echoes = ts.some((t) => t.length >= 3 && !skip.has(t) && qs.some((w) => {
    const n = commonStart(t, w);
    return n >= 3 && n >= 0.6 * Math.min(t.length, w.length);
  }));
  return echoes ? 'yes' : null;
}

const CONFIRM = ['बरोबर', 'बरोबर आहे', 'सही', 'सही है', 'ठीक है', 'ശരി', 'ശരിയാണ്', 'correct', 'right', 'ok', 'okay', 'submit'];

/** True for "बरोबर", "सही है", "ശരി", "correct" — but not "बरोबर नाही". */
export function parseConfirm(text: string): boolean {
  return CONFIRM.some((c) => containsPhrase(text, c)) && !hasNegation(text);
}

const SOMETIMES = ['sometimes', 'occasionally', 'कधी कधी', 'कधीकधी', 'कभी कभी', 'कभीकभी', 'ചിലപ്പോൾ'];
const DAILY = ['daily', 'every day', 'everyday', 'रोज', 'दररोज', 'हर दिन', 'ദിവസവും', 'എന്നും'];

export function parseTobaccoAnswer(text: string): Tobacco | null {
  if (SOMETIMES.some((w) => containsPhrase(text, w))) return 'sometimes';
  if (DAILY.some((w) => containsStem(text, w))) return 'daily';
  if (parseYesNo(text) === 'no' || containsPhrase(text, 'never') || containsStem(text, 'ഒരിക്കലും')) return 'never';
  return null;
}

export function parseSexAnswer(text: string): Sex | null {
  const n = normalizeText(text);
  if (/(female|woman|स्त्री|महिला|बाई|औरत|സ്ത്രീ)/u.test(n)) return 'female';
  if (/(male|\bman\b|पुरुष|पुरूष|आदमी|പുരുഷ)/u.test(n)) return 'male';
  return null;
}

/** First number in the answer, in any digit script. */
export function parseNumberAnswer(text: string): number | null {
  const m = /\d+(?:\.\d+)?/.exec(toAsciiDigits(text));
  return m ? Number(m[0]) : null;
}

/** Low recogniser confidence (missing and 0 count as low — some engines never report it). */
export const LOW_SPEECH_CONFIDENCE = 0.6;
export function isLowSpeechConfidence(confidence: number | null | undefined): boolean {
  return confidence === null || confidence === undefined || !(confidence >= LOW_SPEECH_CONFIDENCE);
}
