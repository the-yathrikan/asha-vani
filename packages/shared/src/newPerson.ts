import type { Sex } from './schemas/common';
import { parseNumberAnswer, parseSexAnswer } from './answers';
import { containsPhrase, containsStem, normalizeText, toAsciiDigits, tokens } from './text';
import { dayOfLife } from './visits';

/** Newborn visits run to day 42; a baby older than that is not registered through this flow. */
export const NEWBORN_MAX_DAYS = 42;

const NEW_WORDS = ['new', 'नवीन', 'नवा', 'नवी', 'नया', 'नयी', 'नई', 'പുതിയ', 'പുതു'];

/** "new" / "नवीन" / "नया" / "പുതിയ ആൾ" → true: she is registering someone not on her list. */
export function isNewPersonAnswer(text: string): boolean {
  return NEW_WORDS.some((w) => containsStem(text, w));
}

const GIRL = /(girl|मुलगी|लडकी|बेटी|മോള്|പെൺ)/u;
const BOY = /(boy|मुलगा|लडका|बेटा|മോൻ|ആൺ)/u;

/** Sex of a baby: "मुलगी" / "लड़का" / "ആൺകുട്ടി", or the adult words. */
export function parseBabySexAnswer(text: string): Sex | null {
  const n = normalizeText(text);
  if (GIRL.test(n)) return 'female';
  if (BOY.test(n)) return 'male';
  return parseSexAnswer(text);
}

const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  एक: 1, दोन: 2, तीन: 3, चार: 4, पाच: 5, सहा: 6, सात: 7, आठ: 8, नऊ: 9, दहा: 10,
  दो: 2, पांच: 5, छह: 6, छः: 6, नौ: 9, दस: 10,
  ഒന്ന്: 1, രണ്ട്: 2, മൂന്ന്: 3, നാല്: 4, അഞ്ച്: 5, ആറ്: 6, ഏഴ്: 7, എട്ട്: 8, ഒമ്പത്: 9, പത്ത്: 10,
};

function spokenNumber(text: string): number | null {
  const digits = parseNumberAnswer(text);
  if (digits !== null) return digits;
  for (const t of tokens(text)) if (NUMBER_WORDS[t] !== undefined) return NUMBER_WORDS[t]!;
  return null;
}

function addDays(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y, m - 1, d + days)).toISOString().slice(0, 10);
}

const DAY_WORDS = /(day|दिवस|दिन|ദിവസ)/u;
const WEEK_WORDS = /(week|आठवड|हफ्त|सप्ताह|ആഴ്ച)/u;
const TODAY = ['today', 'आज', 'ഇന്ന്', 'ഇന്നു'];
const YESTERDAY = ['yesterday', 'काल', 'कल', 'ഇന്നലെ'];
const DAY_BEFORE = ['परवा', 'परसों', 'മിനിഞ്ഞാന്ന്'];

/**
 * When the baby was born, as she says it: "आज", "काल", "3 दिवसांपूर्वी", "दो हफ़्ते पहले",
 * "12/12" or "12/12/2026". Returns an ISO date within the newborn period (today back to day 42), else null.
 */
export function parseDobAnswer(text: string, today: string): string | null {
  const n = normalizeText(text);
  let dob: string | null = null;
  const date = /(\d{1,2})\s*[/-]\s*(\d{1,2})(?:\s*[/-]\s*(\d{2,4}))?/.exec(toAsciiDigits(text));
  if (date) {
    const [, d, m, y] = date;
    const day = Number(d);
    const month = Number(m);
    let year = y ? Number(y.length === 2 ? `20${y}` : y) : Number(today.slice(0, 4));
    const at = (yr: number) => new Date(Date.UTC(yr, month - 1, day));
    if (!y && at(year).toISOString().slice(0, 10) > today) year -= 1; // "28/12" said on 2 January
    const dt = at(year);
    if (dt.getUTCMonth() !== month - 1) return null; // 31/02, 0/12, 5/13
    dob = dt.toISOString().slice(0, 10);
  } else {
    const num = spokenNumber(text);
    if (num !== null && WEEK_WORDS.test(n)) dob = addDays(today, -7 * num);
    else if (num !== null && DAY_WORDS.test(n)) dob = addDays(today, -num);
    else if (DAY_BEFORE.some((w) => containsPhrase(text, w))) dob = addDays(today, -2);
    else if (YESTERDAY.some((w) => containsPhrase(text, w))) dob = addDays(today, -1);
    else if (TODAY.some((w) => containsStem(text, w))) dob = today;
  }
  if (dob === null) return null;
  const day = dayOfLife(dob, today);
  return day >= 1 && day <= NEWBORN_MAX_DAYS + 1 ? dob : null;
}

/** Date of birth for someone known only by age: the same day-of-year, `age` years back. */
export function dobFromAge(age: number, today: string): string {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return new Date(Date.UTC(y - Math.floor(age), m - 1, d)).toISOString().slice(0, 10);
}

const NAME_FILLERS = new Set([
  'name', 'is', 'her', 'mother', 'mothers', 'the', 'its', 'it',
  'नाव', 'आहे', 'आईचे', 'आईचं', 'आई', 'तिचे', 'त्यांचे',
  'नाम', 'है', 'माँ', 'मां', 'माता', 'का', 'की', 'उसका',
  'പേര്', 'അമ്മയുടെ', 'അമ്മ', 'ആണ്',
]);

/** "आईचे नाव सुनीता जाधव आहे" → "सुनीता जाधव": her words without the framing, original script kept. */
export function cleanSpokenName(text: string): string {
  return text
    .replace(/['’]/g, '')
    .replace(/[.,!?।"“”]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !NAME_FILLERS.has(normalizeText(w).replace(/\s/g, '')))
    .slice(0, 4)
    .join(' ');
}

/** Whole words only, so names that merely start like "new" ("नवाब", "Newton") are kept. */
const NOT_NAME_WORDS = new Set([
  'new', 'person', 'one', 'नवीन', 'नवा', 'नवी', 'नवे', 'नया', 'नयी', 'नई', 'नए', 'പുതിയ', 'പുതിയത്', 'പുതിയൊരു',
  'व्यक्ती', 'व्यक्ति', 'माणूस', 'आदमी', 'ആൾ', 'ആള്', 'ആളാണ്',
]);

/** "नवीन, राजेश काळे" / "new person Rajesh Kale" → "राजेश काळे" / "Rajesh Kale"; "" when only "new" was said. */
export function nameAfterNew(text: string): string {
  const rest = text
    .replace(/[.,!?।"“”]/g, ' ')
    .split(/\s+/)
    .filter((w) => w && !NOT_NAME_WORDS.has(normalizeText(w)))
    .join(' ');
  return cleanSpokenName(rest);
}

/** Register name for a newborn not yet named: "Baby of <mother>", as in the HMIS registers. */
export function babyName(mother: string): string {
  return `Baby of ${mother.trim()}`;
}
