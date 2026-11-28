/**
 * Simple Devanagari / Malayalam → Latin transliteration used only for
 * sound-alike name matching (not for display). Applies schwa deletion at word ends.
 */

const DEVA_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o',
};
const DEVA_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o',
};
const DEVA_CONS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n', 'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h',
};

const ML_VOWELS: Record<string, string> = {
  'അ': 'a', 'ആ': 'aa', 'ഇ': 'i', 'ഈ': 'i', 'ഉ': 'u', 'ഊ': 'u', 'ഋ': 'ri', 'എ': 'e', 'ഏ': 'e', 'ഐ': 'ai', 'ഒ': 'o', 'ഓ': 'o', 'ഔ': 'au',
};
const ML_MATRAS: Record<string, string> = {
  'ാ': 'a', 'ി': 'i', 'ീ': 'i', 'ു': 'u', 'ൂ': 'u', 'ൃ': 'ri', 'െ': 'e', 'േ': 'e', 'ൈ': 'ai', 'ൊ': 'o', 'ോ': 'o', 'ൌ': 'au', 'ൗ': 'au',
};
const ML_CONS: Record<string, string> = {
  'ക': 'k', 'ഖ': 'kh', 'ഗ': 'g', 'ഘ': 'gh', 'ങ': 'ng', 'ച': 'ch', 'ഛ': 'chh', 'ജ': 'j', 'ഝ': 'jh', 'ഞ': 'nj',
  'ട': 't', 'ഠ': 'th', 'ഡ': 'd', 'ഢ': 'dh', 'ണ': 'n', 'ത': 'th', 'ഥ': 'th', 'ദ': 'd', 'ധ': 'dh', 'ന': 'n',
  'പ': 'p', 'ഫ': 'ph', 'ബ': 'b', 'ഭ': 'bh', 'മ': 'm', 'യ': 'y', 'ര': 'r', 'ല': 'l', 'വ': 'v', 'ശ': 'sh',
  'ഷ': 'sh', 'സ': 's', 'ഹ': 'h', 'ള': 'l', 'ഴ': 'zh', 'റ': 'r',
};
const ML_CHILLU: Record<string, string> = { 'ൺ': 'n', 'ൻ': 'n', 'ർ': 'r', 'ൽ': 'l', 'ൾ': 'l', 'ൿ': 'k' };

const VIRAMA = new Set(['्', '്']);
const NASAL = new Set(['ं', 'ँ', 'ം']);

function transliterateWord(word: string): string {
  let out = '';
  let pendingA = false; // consonant written, inherent "a" not yet resolved
  let malayalam = false;
  for (const ch of word) {
    const cons = DEVA_CONS[ch] ?? ML_CONS[ch];
    const vowel = DEVA_VOWELS[ch] ?? ML_VOWELS[ch];
    const matra = DEVA_MATRAS[ch] ?? ML_MATRAS[ch];
    const chillu = ML_CHILLU[ch];
    if (cons !== undefined) {
      if (pendingA) out += 'a';
      out += cons;
      pendingA = true;
      malayalam = ML_CONS[ch] !== undefined;
    } else if (matra !== undefined) {
      out += matra;
      pendingA = false;
    } else if (VIRAMA.has(ch)) {
      pendingA = false;
    } else if (vowel !== undefined || chillu !== undefined || NASAL.has(ch) || ch === 'ः') {
      if (pendingA) out += 'a';
      pendingA = false;
      out += vowel ?? chillu ?? (ch === 'ः' ? 'h' : 'n');
    } else {
      // Anything else ends the syllable like a word boundary: the schwa is dropped.
      pendingA = false;
      out += ch;
    }
  }
  // Hindi/Marathi drop a word-final inherent "a" (राम → ram); Malayalam keeps it (അമ്മ → amma).
  return pendingA && malayalam ? `${out}a` : out;
}

export function transliterate(text: string): string {
  return text
    .normalize('NFC')
    .replace(/़/g, '')
    .split(/\s+/)
    .filter(Boolean)
    .map(transliterateWord)
    .join(' ')
    .toLowerCase();
}

/** "Ramesh Patil" → "R.P."; "रमेश पाटील" → "R.P." — the only identity sent by SMS. */
export function initialsOf(name: string): string {
  return transliterate(name)
    .split(' ')
    .map((w) => w.replace(/[^a-z]/g, ''))
    .filter(Boolean)
    .map((w) => `${w[0]!.toUpperCase()}.`)
    .join('');
}
