import type { DetectedLang, Lang } from './schemas/common';
import type { DangerSign, DetectedDanger, NewbornCheck, NewbornLlmOutput } from './schemas/newborn';
import { DANGER_SIGNS, NEWBORN_CHECKS } from './schemas/newborn';
import { clauses, containsStem, hasNegation, normalizeText, similarity, tokens } from './text';

/**
 * Per-language danger-phrase list for home-based newborn care.
 *
 * REVIEW STATUS: drafted from HBNC danger signs; must be signed off by a clinician
 * and a native speaker of each dialect (Vidarbha/Marathwada Marathi, Bhojpuri-
 * influenced Hindi, Malabar Malayalam) before field use. Bump the version on change.
 * Phrases are matched as word prefixes after normalisation, so suffixes are tolerated.
 */
export const DANGER_PHRASES_VERSION = '2026-11-28.draft';

type PhraseList = Record<DangerSign, readonly string[]>;

export const DANGER_PHRASES: Record<Lang | 'en', PhraseList> = {
  mr: {
    notFeeding: ['दूध ओढत नाही', 'दूध पीत नाही', 'दूध पित नाही', 'चोखत नाही', 'अंगावर पीत नाही', 'स्तनपान करत नाही', 'दूध घेत नाही'],
    cold: ['पाय थंड', 'हात पाय थंड', 'अंग थंड', 'शरीर थंड', 'थंड पडले', 'थंड लागत'],
    fever: ['ताप', 'अंग गरम', 'अंग तापले'],
    fastBreathing: ['जलद श्वास', 'भरभर श्वास', 'धाप', 'श्वास घ्यायला त्रास', 'दम लागतो'],
    chestIndrawing: ['छाती आत ओढली', 'बरगड्या आत', 'छाती आत जाते'],
    convulsions: ['झटके', 'आकडी', 'फिट येते'],
    lethargic: ['सुस्त', 'हालचाल करत नाही', 'रडत नाही', 'बेशुद्ध', 'मलूल'],
    jaundice: ['पिवळे', 'पिवळा', 'कावीळ', 'तळवे पिवळे'],
    cordInfection: ['नाळ लाल', 'नाळेतून पू', 'नाळेला पू', 'नाळ सुजली', 'नाळेतून वास'],
    vomiting: ['उलटी', 'उलट्या'],
    diarrhoeaBlood: ['संडासात रक्त', 'जुलाब', 'पातळ संडास'],
    skinPustules: ['फोड', 'पुरळ', 'पुळ्या'],
    bleeding: ['रक्तस्त्राव', 'रक्त येते'],
  },
  hi: {
    notFeeding: ['दूध नहीं पी', 'दूध नहीं पीता', 'दूध नहीं पीती', 'दूध नहीं खींच', 'स्तनपान नहीं', 'चूस नहीं', 'दूध ठीक से नहीं'],
    cold: ['पैर ठंडे', 'हाथ पैर ठंडे', 'शरीर ठंडा', 'बदन ठंडा', 'ठंडा पड़'],
    fever: ['बुखार', 'ताप', 'शरीर गरम', 'बदन गरम'],
    fastBreathing: ['तेज सांस', 'जल्दी जल्दी सांस', 'सांस लेने में तकलीफ', 'सांस फूल', 'हांफ'],
    chestIndrawing: ['छाती अंदर धंस', 'पसली चल', 'छाती अंदर जा'],
    convulsions: ['झटके', 'दौरा', 'मिर्गी', 'अकड़'],
    lethargic: ['सुस्त', 'हिलता नहीं', 'रोता नहीं', 'बेहोश', 'ढीला'],
    jaundice: ['पीला', 'पीली', 'पीलिया', 'हथेली पीली', 'तलवे पीले'],
    cordInfection: ['नाल लाल', 'नाल से मवाद', 'नाल में पस', 'नाल सूज', 'नाल से बदबू'],
    vomiting: ['उल्टी', 'उलटी'],
    diarrhoeaBlood: ['दस्त', 'टट्टी में खून', 'पतली टट्टी'],
    skinPustules: ['फोड़े', 'फुंसी', 'दाने'],
    bleeding: ['खून बह', 'खून आ'],
  },
  ml: {
    notFeeding: ['പാൽ കുടിക്കുന്നില്ല', 'മുല കുടിക്കുന്നില്ല', 'പാൽ വലിക്കുന്നില്ല', 'കുടിക്കുന്നില്ല'],
    cold: ['കാൽ തണുത്ത', 'കാലുകൾ തണുത്ത', 'ശരീരം തണുത്ത', 'തണുപ്പ്', 'തണുത്തിരിക്കുന്നു'],
    fever: ['പനി', 'ചൂട് കൂടുതൽ', 'ശരീരം ചൂട്'],
    fastBreathing: ['വേഗത്തിൽ ശ്വാസ', 'ശ്വാസം മുട്ട', 'ശ്വാസതടസ്സം', 'കിതപ്പ്'],
    chestIndrawing: ['നെഞ്ച് ഉള്ളിലേക്ക്', 'വാരിയെല്ല് ഉള്ളിലേക്ക്'],
    convulsions: ['ജന്നി', 'അപസ്മാരം', 'വിറയൽ'],
    lethargic: ['അനങ്ങുന്നില്ല', 'കരയുന്നില്ല', 'തളർന്ന', 'ബോധമില്ല'],
    jaundice: ['മഞ്ഞ', 'മഞ്ഞപ്പിത്തം', 'ഉള്ളംകാൽ മഞ്ഞ'],
    cordInfection: ['പൊക്കിൾ ചുവന്ന', 'പൊക്കിളിൽ പഴുപ്പ്', 'പൊക്കിൾ വീങ്ങ', 'പൊക്കിളിൽ നിന്ന് ദുർഗന്ധം'],
    vomiting: ['ഛർദ്ദി', 'ശർദ്ദി'],
    diarrhoeaBlood: ['വയറിളക്കം', 'മലത്തിൽ രക്തം'],
    skinPustules: ['കുരു', 'പൊള്ളൽ'],
    bleeding: ['രക്തസ്രാവം', 'രക്തം വരുന്നു'],
  },
  en: {
    notFeeding: ['not feeding', 'not latching', 'not sucking', 'not drinking milk', 'poor feeding', 'stopped feeding'],
    cold: ['feet cold', 'cold feet', 'cold to touch', 'body cold', 'hypothermia', 'feels cold'],
    fever: ['fever', 'very hot', 'body hot'],
    fastBreathing: ['fast breathing', 'breathing fast', 'difficulty breathing', 'breathless', 'gasping'],
    chestIndrawing: ['chest indrawing', 'chest drawing in'],
    convulsions: ['convulsion', 'fits', 'seizure'],
    lethargic: ['lethargic', 'not moving', 'unconscious', 'not crying', 'floppy'],
    jaundice: ['yellow', 'jaundice'],
    cordInfection: ['cord red', 'pus from cord', 'cord pus', 'cord swollen', 'cord smell', 'cord infection'],
    vomiting: ['vomit'],
    diarrhoeaBlood: ['diarrhoea', 'diarrhea', 'blood in stool', 'loose motion'],
    skinPustules: ['pustule', 'boils', 'skin rash'],
    bleeding: ['bleeding'],
  },
};

/** Phrases that state a danger by themselves contain a negation ("दूध ओढत नाही"); for the rest a negation in the clause cancels them ("ताप नाही"). */
function phraseIsNegative(phrase: string): boolean {
  return hasNegation(phrase);
}

const FUZZY_THRESHOLD = 0.75;
const SEARCH_LANGS: readonly (Lang | 'en')[] = ['mr', 'hi', 'ml', 'en'];

/** Matches her words against every language's list (speech is often code-mixed). */
export function matchDangerPhrases(transcript: string): DetectedDanger[] {
  const found = new Map<DangerSign, DetectedDanger>();
  for (const clause of clauses(transcript)) {
    const negated = hasNegation(clause);
    const clauseTokens = tokens(clause);
    for (const lang of SEARCH_LANGS) {
      for (const sign of DANGER_SIGNS) {
        for (const phrase of DANGER_PHRASES[lang][sign]) {
          const selfNegative = phraseIsNegative(phrase);
          if (negated && !selfNegative) continue;
          const certainty = containsStem(clause, phrase)
            ? 'matched'
            : fuzzyContains(clauseTokens, phrase)
              ? 'uncertain'
              : null;
          if (!certainty) continue;
          const prev = found.get(sign);
          if (!prev || (prev.certainty === 'uncertain' && certainty === 'matched')) {
            found.set(sign, { sign, sourceText: clause, certainty, needsConfirmation: certainty !== 'matched', source: 'phrase' });
          }
        }
      }
    }
  }
  return [...found.values()];
}

/**
 * Sliding-window fuzzy match on content words only, for accents and recogniser
 * misspellings ("थंड" heard as "थंडं"). Negation words are ignored so that
 * "दूध ओढत नाही" does not look like "रडत नाही".
 */
function fuzzyContains(clauseTokens: string[], phrase: string): boolean {
  const content = (ts: string[]) => ts.filter((t) => !hasNegation(t));
  const p = content(normalizeText(phrase).split(' '));
  const target = p.join(' ');
  if (target.replace(/ /g, '').length < 4) return false;
  for (let i = 0; i + p.length <= clauseTokens.length; i++) {
    const window = content(clauseTokens.slice(i, i + p.length + 1)).slice(0, p.length).join(' ');
    if (similarity(window, target) >= FUZZY_THRESHOLD) return true;
  }
  return false;
}

/**
 * Combines the phrase list with the LLM. Anything either source finds is kept;
 * only signs confirmed by the phrase list skip her confirmation.
 */
export function mergeDangerSigns(phraseHits: DetectedDanger[], llmSigns: NewbornLlmOutput['dangerSigns']): DetectedDanger[] {
  const out = new Map<DangerSign, DetectedDanger>(phraseHits.map((h) => [h.sign, h]));
  for (const l of llmSigns) {
    const hit = out.get(l.sign);
    if (hit) {
      const certainty = hit.certainty === 'matched' || l.confidence >= 0.75 ? 'matched' : 'uncertain';
      out.set(l.sign, { ...hit, certainty, needsConfirmation: certainty !== 'matched', source: 'both' });
    } else {
      out.set(l.sign, { sign: l.sign, sourceText: l.sourceText, certainty: 'uncertain', needsConfirmation: true, source: 'llm' });
    }
  }
  return DANGER_SIGNS.filter((s) => out.has(s)).map((s) => out.get(s)!);
}

const CHECK_KEYWORDS: Record<NewbornCheck, readonly string[]> = {
  temperature: ['थंड', 'गरम', 'ताप', 'ठंड', 'बुखार', 'तापमान', 'തണുപ്പ', 'തണുത്ത', 'ചൂട', 'പനി', 'cold', 'warm', 'fever', 'temperature', 'hot'],
  feeding: ['दूध', 'स्तनपान', 'चोख', 'चूस', 'പാൽ', 'മുല', 'feed', 'latch', 'milk', 'breastfeed', 'suck'],
  breathing: ['श्वास', 'सांस', 'धाप', 'ശ്വാസ', 'breath'],
  cord: ['नाळ', 'नाळे', 'नाल', 'പൊക്കിൾ', 'cord', 'navel'],
};

const SIGN_TO_CHECK: Partial<Record<DangerSign, NewbornCheck>> = {
  notFeeding: 'feeding',
  cold: 'temperature',
  fever: 'temperature',
  fastBreathing: 'breathing',
  chestIndrawing: 'breathing',
  cordInfection: 'cord',
};

export function mentionedChecks(transcript: string, signs: readonly DangerSign[] = []): NewbornCheck[] {
  const set = new Set<NewbornCheck>();
  for (const check of NEWBORN_CHECKS) {
    if (CHECK_KEYWORDS[check].some((k) => containsStem(transcript, k))) set.add(check);
  }
  for (const s of signs) {
    const c = SIGN_TO_CHECK[s];
    if (c) set.add(c);
  }
  return NEWBORN_CHECKS.filter((c) => set.has(c));
}

export function unmentionedChecks(mentioned: readonly NewbornCheck[]): NewbornCheck[] {
  return NEWBORN_CHECKS.filter((c) => !mentioned.includes(c));
}

/** Rule-based newborn extraction: the offline / no-LLM fallback and the LLM test double. */
export function ruleExtractNewborn(transcript: string, language: DetectedLang): NewbornLlmOutput {
  const hits = matchDangerPhrases(transcript);
  return {
    language,
    dangerSigns: hits.map((h) => ({ sign: h.sign, sourceText: h.sourceText, confidence: h.certainty === 'matched' ? 0.9 : 0.6 })),
    mentionedChecks: mentionedChecks(transcript, hits.map((h) => h.sign)),
    note: transcript.trim(),
  };
}
