import type { DetectedLang } from './schemas/common';
import type { CbacField, CbacFields, CbacLlmOutput, Mention, Symptom } from './schemas/cbac';
import { emptyCbacFields } from './cbac';
import { clauses, containsStem, hasNegation, normalizeText, toAsciiDigits } from './text';
import { parseYesNo } from './answers';

/**
 * Rule-based CBAC extraction. Used for the live chips on the client, offline
 * scoring, and as the deterministic LLM adapter in development and tests.
 * The production path is the LLM; this only needs to be safe, not clever.
 */

const V = {
  tobacco: ['smok', 'bidi', 'beedi', 'cigarette', 'tobacco', 'gutka', 'gutkha', 'kharra', 'khaini', 'बिडी', 'बीडी', 'विडी', 'सिगारेट', 'सिगरेट', 'तंबाखू', 'तंबाकू', 'गुटखा', 'खर्रा', 'खैनी', 'धूम्रपान', 'പുകവലി', 'ബീഡി', 'സിഗരറ്റ്', 'പുകയില'],
  alcohol: ['alcohol', 'drink', 'liquor', 'daru', 'beer', 'toddy', 'दारू', 'दारु', 'शराब', 'मद्य', 'മദ്യ', 'കള്ള്'],
  exercise: ['exercise', 'walk', 'yoga', 'workout', 'व्यायाम', 'चालणे', 'चालतो', 'चालते', 'फिरायला', 'कसरत', 'योग', 'टहल', 'सैर', 'വ്യായാമ', 'നടത്ത', 'നടക്ക', 'യോഗ'],
  relative: ['mother', 'father', 'brother', 'sister', 'parent', 'family', 'आई', 'वडील', 'वडिलां', 'बाबा', 'भाऊ', 'बहीण', 'बहिण', 'मां', 'माता', 'पिता', 'पापा', 'भाई', 'बहन', 'परिवार', 'कुटुंब', 'അമ്മ', 'അച്ഛ', 'സഹോദര', 'കുടുംബ'],
  condition: ['diabetes', 'sugar', 'bp', 'blood pressure', 'hypertension', 'heart', 'history', 'मधुमेह', 'शुगर', 'साखर', 'डायबिटीज', 'रक्तदाब', 'हृदय', 'हार्ट', 'दिल', 'प्रमेह', 'ഷുഗർ', 'പ്രമേഹ', 'പ്രഷർ', 'ബിപി', 'രക്തസമ്മർദ്ദ', 'ഹൃദ', 'बीपी'],
  sometimes: ['sometimes', 'occasionally', 'कधी कधी', 'कधीकधी', 'कभी कभी', 'कभीकभी', 'ചിലപ്പോൾ'],
  daily: ['daily', 'every day', 'everyday', 'रोज', 'दररोज', 'रोजाना', 'हर दिन', 'दिवसाला', 'ദിവസവും', 'എന്നും', 'എല്ലാ ദിവസവും'],
  male: ['male', 'पुरुष', 'पुरूष', 'आदमी', 'പുരുഷ'],
  female: ['female', 'woman', 'स्त्री', 'महिला', 'बाई', 'औरत', 'സ്ത്രീ'],
  waist: ['waist', 'कंबर', 'कमर', 'അരവണ്ണ', 'അരക്കെട്ട'],
  age: ['age', 'aged', 'वय', 'उम्र', 'उमर', 'പ്രായ'],
};

const SYMPTOM_VOCAB: Record<Symptom, readonly string[]> = {
  cough2w: ['cough', 'खोकला', 'खोकल', 'खांसी', 'खासी', 'ചുമ'],
  fever: ['fever', 'ताप', 'बुखार', 'പനി'],
  bloodSputum: ['blood in sputum', 'थुंकीत रक्त', 'बलगम में खून', 'കഫത്തിൽ രക്തം'],
  weightLoss: ['weight loss', 'losing weight', 'वजन कमी', 'वजन घट', 'ഭാരം കുറ'],
  nightSweats: ['night sweat', 'रात्री घाम', 'रात को पसीना', 'രാത്രി വിയർ'],
  breathless: ['breathless', 'short of breath', 'धाप लाग', 'सांस फूल', 'ശ്വാസം മുട്ട'],
};

const any = (clause: string, words: readonly string[]) => words.some((w) => containsStem(clause, w));

const NUM = String.raw`(\d{1,3}(?:\.\d+)?)`;
const AGE_RES = [
  new RegExp(String.raw`(?:\bage\b|\baged\b|वय|उम्र|उमर|പ്രായം)\D{0,12}?${NUM}`, 'iu'),
  new RegExp(String.raw`${NUM}\s*(?:years?|yrs?|वर्ष|साल|വയസ)`, 'iu'),
];
const WAIST_RES = [
  new RegExp(String.raw`(?:waist|कंबर|कमर|അരവണ്ണം|അരക്കെട്ട്)\D{0,15}?${NUM}`, 'iu'),
  new RegExp(String.raw`${NUM}\s*(?:cm|से\.?\s?मी|सेमी|सेंटीमीटर|സെ\.?\s?മീ|സെന്റിമീറ്റർ)`, 'iu'),
];

function firstNumber(clause: string, res: readonly RegExp[]): number | null {
  for (const re of res) {
    const m = re.exec(clause);
    if (m) return Number(m[1]);
  }
  return null;
}

function isFieldClause(clause: string): boolean {
  return (
    /\d/.test(clause) ||
    hasNegation(clause) ||
    Object.values(V).some((ws) => any(clause, ws)) ||
    Object.values(SYMPTOM_VOCAB).some((ws) => any(clause, ws))
  );
}

/** Words people open with before the name ("ok, Ramesh…", "ഓക്കെ…", "हां ठीक है…"); never a name by themselves. */
const OPENERS = new Set([
  'ok', 'okay', 'okk', 'okey', 'hello', 'hi', 'so', 'um', 'uh', 'hmm', 'yes', 'now', 'start',
  'ओके', 'ओक', 'हॅलो', 'हेलो', 'हलो', 'नमस्ते', 'नमस्कार', 'हां', 'हा', 'हो', 'ठीक', 'है', 'बरं', 'बर', 'चला', 'अच्छा', 'अब', 'आता',
  'ഓക്കെ', 'ഓകെ', 'ഒക്കെ', 'ഹലോ', 'നമസ്കാരം', 'ശരി', 'അതെ', 'ഇനി',
]);

/** The first clause with its leading opener words removed; clauses that are only openers are skipped. */
function nameClause(cls: readonly string[]): string | undefined {
  for (const c of cls) {
    const words = c.split(/\s+/);
    const start = words.findIndex((w) => !OPENERS.has(normalizeText(w)));
    if (start >= 0) return words.slice(start).join(' ');
  }
  return undefined;
}

function detectName(cls: readonly string[]): CbacLlmOutput['name'] {
  const first = nameClause(cls);
  if (first !== undefined) {
    const words = first.split(/\s+/);
    if (words.length <= 3 && !isFieldClause(first)) return { value: first, sourceText: first, confidence: 0.8 };
    const lead = /^(\p{L}[\p{L}\p{M}]*(?:\s\p{L}[\p{L}\p{M}]*)?)\s+(?:age|aged|वय|उम्र|പ്രായം)/iu.exec(first);
    if (lead) return { value: lead[1]!, sourceText: first, confidence: 0.7 };
  }
  return { value: null, sourceText: null, confidence: 0 };
}

export function ruleExtractCbac(transcript: string, language: DetectedLang, opts: { correction?: boolean } = {}): CbacLlmOutput {
  const text = toAsciiDigits(transcript);
  const cls = clauses(text);
  const fields: CbacFields = emptyCbacFields();
  const mentions: Mention[] = [];
  const set = <K extends CbacField>(field: K, value: CbacFields[K]['value'], sourceText: string, confidence: number) => {
    fields[field] = { value, sourceText, confidence } as CbacFields[K];
  };
  const mention = (field: CbacField, value: string, sourceText: string) => mentions.push({ field, value, sourceText });
  const positives = new Set<Symptom>();
  const symptomSources: string[] = [];

  for (const c of cls) {
    const neg = hasNegation(c);
    if (any(c, V.age) || /years?|वर्ष|साल|വയസ/iu.test(c)) {
      const age = firstNumber(c, AGE_RES);
      if (age !== null) {
        set('age', age, c, 0.9);
        mention('age', String(age), c);
      }
    }
    const waist = any(c, V.waist) || /cm|सेमी|से\.?\s?मी|सेंटीमीटर|സെ/iu.test(c) ? firstNumber(c, WAIST_RES) : null;
    if (waist !== null) {
      set('waistCm', waist, c, 0.9);
      mention('waistCm', String(waist), c);
    }
    if (any(c, V.tobacco)) {
      const v = any(c, V.sometimes) ? 'sometimes' : neg ? 'never' : any(c, V.daily) ? 'daily' : 'current';
      mention('tobacco', v, c);
      if (v !== 'current') set('tobacco', v, c, 0.85);
    }
    if (any(c, V.alcohol)) {
      const v = neg || any(c, V.sometimes) ? false : any(c, V.daily) ? true : null;
      if (v !== null) {
        set('alcoholDaily', v, c, 0.85);
        mention('alcoholDaily', String(v), c);
      }
    }
    if (any(c, V.exercise)) {
      const v = !neg;
      set('exercise150', v, c, neg ? 0.85 : 0.7);
      mention('exercise150', String(v), c);
    }
    if (any(c, V.relative) && any(c, V.condition)) {
      set('familyHistory', !neg, c, 0.85);
      mention('familyHistory', String(!neg), c);
    }
    if (any(c, V.male) || any(c, V.female)) set('sex', any(c, V.female) ? 'female' : 'male', c, 0.85);
    for (const [s, words] of Object.entries(SYMPTOM_VOCAB) as [Symptom, readonly string[]][]) {
      if (any(c, words)) {
        if (!symptomSources.includes(c)) symptomSources.push(c);
        if (!neg) positives.add(s);
      }
    }
  }
  if (symptomSources.length > 0) set('symptoms', [...positives], symptomSources.join(', '), 0.85);
  const name = opts.correction ? { value: null, sourceText: null, confidence: 0 } : detectName(cls);
  return { language, name, fields, mentions };
}

/** Which chips to tick while she is still speaking. */
export function heardFields(transcript: string): CbacField[] {
  const out = ruleExtractCbac(transcript, 'en');
  const heard = new Set<CbacField>(out.mentions.map((m) => m.field));
  for (const [k, f] of Object.entries(out.fields) as [CbacField, { value: unknown }][]) if (f.value !== null) heard.add(k);
  return [...heard];
}


const CHANGE_WORDS = ['correction', 'change', 'wrong', 'mistake', 'दुरुस्ती', 'दुरुस्त', 'बदल', 'चूक', 'सुधार', 'गलत', 'തിരുത്ത', 'മാറ്റ', 'തെറ്റ'];

/** "തിരുത്തൽ", "दुरुस्ती", "change it", a bare "no": she wants to correct something but has not said what yet. */
export function isCorrectionRequest(text: string): boolean {
  if (heardFields(text).length > 0) return false;
  return CHANGE_WORDS.some((w) => containsStem(text, w)) || parseYesNo(text) === 'no';
}
