import type { Sex } from './schemas/common';
import type { Tobacco } from './schemas/cbac';
import { containsPhrase, containsStem, hasNegation, normalizeText, toAsciiDigits, tokens } from './text';

const YES = new Set(['yes', 'yeah', 'yep', 'haan', 'han', 'ho', 'hoy', 'हो', 'होय', 'हां', 'जी', 'അതെ', 'ഉണ്ട്', 'ഉവ്വ്', 'ആണ്', 'ശരി']);
const NO = new Set(['no', 'nope', 'nahi', 'nai', 'नाही', 'नाय', 'नको', 'नहीं', 'नही', 'ना', 'ഇല്ല', 'അല്ല', 'വേണ്ട']);

/** "हो" / "नाही" / "हाँ" / "ഇല്ല"… → yes / no; null when unclear or both. */
export function parseYesNo(text: string): 'yes' | 'no' | null {
  const ts = tokens(text);
  const yes = ts.some((t) => YES.has(t));
  const no = ts.some((t) => NO.has(t) || t.endsWith('ില്ല'));
  if (yes === no) return null;
  return yes ? 'yes' : 'no';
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
