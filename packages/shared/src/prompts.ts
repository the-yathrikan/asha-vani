import type { Lang } from './schemas/common';
import type { CbacField, CbacScore, CbacValues, Symptom, Tobacco } from './schemas/cbac';
import type { DangerSign, NewbornCheck } from './schemas/newborn';
import { CBAC_FIELDS } from './schemas/cbac';

/**
 * Every spoken prompt, in each language plus an English gloss shown under it.
 * TRANSLATION STATUS: draft; needs native-speaker review per dialect before field use.
 */
export type L = Lang | 'en';
export type Spoken = { text: string; gloss: string };

const ASK: Record<CbacField, Record<L, string>> = {
  age: {
    mr: '{name} चे वय किती आहे?', hi: '{name} की उम्र कितनी है?', ml: '{name}-ന്റെ പ്രായം എത്ര?', en: "What is {name}'s age?",
  },
  sex: {
    mr: '{name} पुरुष आहेत की स्त्री?', hi: '{name} पुरुष हैं या महिला?', ml: '{name} പുരുഷനാണോ സ്ത്രീയാണോ?', en: 'Is {name} a man or a woman?',
  },
  tobacco: {
    mr: '{name} तंबाखू किंवा बिडी घेतात का — रोज, कधी कधी की कधीच नाही?',
    hi: 'क्या {name} तंबाकू या बीड़ी लेते हैं — रोज़, कभी-कभी या कभी नहीं?',
    ml: '{name} പുകയിലയോ ബീഡിയോ ഉപയോഗിക്കുമോ — ദിവസവും, ചിലപ്പോൾ, അതോ ഒരിക്കലുമില്ലേ?',
    en: 'Does {name} use tobacco or smoke — daily, sometimes or never?',
  },
  alcoholDaily: {
    mr: '{name} रोज दारू पितात का?', hi: 'क्या {name} रोज़ शराब पीते हैं?', ml: '{name} ദിവസവും മദ്യം കഴിക്കുമോ?', en: 'Does {name} drink alcohol daily?',
  },
  waistCm: {
    mr: '{name} ची कंबर किती सेंटीमीटर आहे?', hi: '{name} की कमर कितने सेंटीमीटर है?', ml: '{name}-ന്റെ അരവണ്ണം എത്ര സെന്റിമീറ്റർ?', en: "What is {name}'s waist in cm?",
  },
  exercise150: {
    mr: '{name} आठवड्यात किमान 150 मिनिटे व्यायाम किंवा चालणे करतात का?',
    hi: 'क्या {name} हफ़्ते में कम से कम 150 मिनट व्यायाम या पैदल चलते हैं?',
    ml: '{name} ആഴ്ചയിൽ കുറഞ്ഞത് 150 മിനിറ്റ് വ്യായാമം ചെയ്യുകയോ നടക്കുകയോ ചെയ്യുമോ?',
    en: 'Does {name} exercise or walk at least 150 minutes a week?',
  },
  familyHistory: {
    mr: '{name} च्या आई, वडील, भाऊ किंवा बहिणीला मधुमेह, बीपी किंवा हृदयरोग आहे का?',
    hi: 'क्या {name} के माता, पिता, भाई या बहन को डायबिटीज़, बीपी या दिल की बीमारी है?',
    ml: '{name}-ന്റെ അമ്മ, അച്ഛൻ, സഹോദരൻ അല്ലെങ്കിൽ സഹോദരിക്ക് പ്രമേഹം, ബിപി അല്ലെങ്കിൽ ഹൃദ്രോഗം ഉണ്ടോ?',
    en: "Does {name}'s mother, father, brother or sister have diabetes, BP or heart disease?",
  },
  symptoms: {
    mr: '{name} ला दोन आठवड्यांपेक्षा जास्त खोकला, ताप, थुंकीत रक्त, वजन कमी होणे किंवा रात्री घाम आहे का?',
    hi: 'क्या {name} को दो हफ़्ते से ज़्यादा खांसी, बुखार, बलगम में खून, वज़न घटना या रात को पसीना है?',
    ml: '{name}-ന് രണ്ടാഴ്ചയിൽ കൂടുതൽ ചുമ, പനി, കഫത്തിൽ രക്തം, ഭാരം കുറയൽ അല്ലെങ്കിൽ രാത്രി വിയർപ്പ് ഉണ്ടോ?',
    en: 'Does {name} have cough over 2 weeks, fever, blood in sputum, weight loss or night sweats?',
  },
};

const MSG = {
  confirmValue: { mr: 'मी {value} ऐकले, बरोबर आहे का?', hi: 'मैंने {value} सुना, क्या यह सही है?', ml: 'ഞാൻ കേട്ടത് {value} ആണ്, ശരിയാണോ?', en: 'I heard {value}, is that right?' },
  outOfRange: {
    mr: 'मी {value} ऐकले. {field} साठी हे शक्य नाही. कृपया पुन्हा सांगा.',
    hi: 'मैंने {value} सुना। {field} के लिए यह संभव नहीं है। कृपया फिर से बताइए।',
    ml: 'ഞാൻ കേട്ടത് {value}. {field}-ന് ഇത് സാധ്യമല്ല. ദയവായി വീണ്ടും പറയൂ.',
    en: 'I heard {value}. That is not possible for {field}. Please say it again.',
  },
  conflict: {
    mr: 'तुम्ही "{a}" आणि "{b}" असे दोन्ही म्हणालात. कोणते बरोबर आहे?',
    hi: 'आपने "{a}" और "{b}" दोनों कहा। कौन सा सही है?',
    ml: 'നിങ്ങൾ "{a}" എന്നും "{b}" എന്നും പറഞ്ഞു. ഏതാണ് ശരി?',
    en: 'You said "{a}" and also "{b}". Which is correct?',
  },
  noise: { mr: 'खूप आवाज आहे, कृपया जवळ येऊन पुन्हा सांगा.', hi: 'बहुत शोर है, कृपया पास आकर फिर से बोलिए।', ml: 'വളരെ ശബ്ദമുണ്ട്, ദയവായി അടുത്ത് വന്ന് വീണ്ടും പറയൂ.', en: 'Too much noise, please move closer and repeat.' },
  switchLang: { mr: '{lang} मध्ये बदलायचे का?', hi: 'क्या {lang} में बदलें?', ml: '{lang}-ലേക്ക് മാറണോ?', en: 'Switch to {lang}?' },
  refer: { mr: 'NCD तपासणीसाठी पाठवा', hi: 'NCD जांच के लिए रेफ़र करें', ml: 'NCD പരിശോധനയ്ക്ക് റഫർ ചെയ്യുക', en: 'Refer for NCD screening' },
  sayCorrect: {
    mr: 'सबमिट करण्यासाठी "बरोबर" म्हणा, किंवा दुरुस्ती सांगा.',
    hi: 'जमा करने के लिए "सही" बोलिए, या सुधार बताइए।',
    ml: 'സമർപ്പിക്കാൻ "ശരി" എന്ന് പറയൂ, അല്ലെങ്കിൽ തിരുത്തൽ പറയൂ.',
    en: 'Say "correct" to submit, or say the correction.',
  },
  whatToChange: {
    mr: 'काय बदलायचे? कोणती माहिती आणि बरोबर उत्तर सांगा, उदा. "कंबर 94".',
    hi: 'क्या बदलना है? कौन सी जानकारी और सही जवाब बताइए, जैसे "कमर 94"।',
    ml: 'എന്താണ് മാറ്റേണ്ടത്? ഏത് വിവരം, ശരിയായ ഉത്തരം എന്നിവ പറയൂ, ഉദാ. "അരവണ്ണം 94".',
    en: 'What should I change? Say the field and the right value, for example "waist 94".',
  },
  noChangeHeard: {
    mr: 'बदल ऐकू आला नाही. कोणती माहिती आणि बरोबर उत्तर सांगा, उदा. "कंबर 94".',
    hi: 'कोई बदलाव सुनाई नहीं दिया। कौन सी जानकारी और सही जवाब बताइए, जैसे "कमर 94"।',
    ml: 'മാറ്റമൊന്നും കേട്ടില്ല. ഏത് വിവരം, ശരിയായ ഉത്തരം എന്നിവ പറയൂ, ഉദാ. "അരവണ്ണം 94".',
    en: 'I did not hear a change. Say the field and the right value, for example "waist 94".',
  },
  submitted: { mr: 'सबमिट झाले', hi: 'जमा हो गया', ml: 'സമർപ്പിച്ചു', en: 'Submitted' },
  savedOffline: { mr: 'फोनवर जतन केले', hi: 'फ़ोन पर सेव किया', ml: 'ഫോണിൽ സേവ് ചെയ്തു', en: 'Saved on phone' },
  anmAlerted: { mr: 'ANM ला कळवले', hi: 'ANM को सूचित किया', ml: 'ANM-നെ അറിയിച്ചു', en: 'ANM alerted' },
  timeout: {
    mr: 'सर्व्हरकडून उत्तर आले नाही. पुन्हा प्रयत्न करा किंवा टाइप करा.',
    hi: 'सर्वर से जवाब नहीं आया। फिर से कोशिश करें या टाइप करें।',
    ml: 'സെർവറിൽ നിന്ന് മറുപടിയില്ല. വീണ്ടും ശ്രമിക്കുക അല്ലെങ്കിൽ ടൈപ്പ് ചെയ്യുക.',
    en: 'No reply from the server. Retry or type it.',
  },
  dangerFound: { mr: 'धोक्याची लक्षणे: {signs}.', hi: 'ख़तरे के लक्षण: {signs}।', ml: 'അപകട ലക്ഷണങ്ങൾ: {signs}.', en: 'Danger signs: {signs}.' },
  noDanger: { mr: 'धोक्याचे लक्षण आढळले नाही.', hi: 'ख़तरे का कोई लक्षण नहीं मिला।', ml: 'അപകട ലക്ഷണങ്ങൾ കണ്ടില്ല.', en: 'No danger sign found.' },
  notChecked: { mr: 'तपासले नाही: {checks}.', hi: 'जांच नहीं हुई: {checks}।', ml: 'പരിശോധിച്ചില്ല: {checks}.', en: 'Not checked: {checks}.' },
  confirmDanger: { mr: 'हे बरोबर आहे का: {sign}?', hi: 'क्या यह सही है: {sign}?', ml: 'ഇത് ശരിയാണോ: {sign}?', en: 'Is this right: {sign}?' },
  whoIsThis: { mr: 'हे कोणते {name} आहेत?', hi: 'यह कौन से {name} हैं?', ml: 'ഇത് ഏത് {name} ആണ്?', en: 'Which {name} is this?' },
  score: { mr: 'गुण {score}', hi: 'अंक {score}', ml: 'സ്കോർ {score}', en: 'Score {score}' },
  speakNow: { mr: 'बोला', hi: 'बोलिए', ml: 'സംസാരിക്കൂ', en: 'Speak now' },
  thisPerson: { mr: 'या व्यक्ती', hi: 'यह व्यक्ति', ml: 'ഈ വ്യക്തി', en: 'this person' },
  fromListOrNew: {
    mr: 'हे तुमच्या यादीतील {name} आहेत, की नवीन व्यक्ती?',
    hi: 'क्या यह आपकी सूची वाले {name} हैं, या कोई नया व्यक्ति?',
    ml: 'ഇത് നിങ്ങളുടെ പട്ടികയിലെ {name} ആണോ, അതോ പുതിയ ആളാണോ?',
    en: 'Is this {name} from your list, or a new person?',
  },
  newPerson: { mr: 'नवीन व्यक्ती: {name}', hi: 'नया व्यक्ति: {name}', ml: 'പുതിയ ആൾ: {name}', en: 'New person: {name}' },
  newPersonNoName: { mr: 'नवीन व्यक्ती', hi: 'नया व्यक्ति', ml: 'പുതിയ ആൾ', en: 'New person' },
  confirmNewName: {
    mr: 'नवीन व्यक्ती: {name}. नाव बरोबर असल्यास "बरोबर" म्हणा, नाहीतर नाव पुन्हा सांगा.',
    hi: 'नया व्यक्ति: {name}। नाम सही है तो "सही" बोलिए, वरना नाम फिर से बताइए।',
    ml: 'പുതിയ ആൾ: {name}. പേര് ശരിയാണെങ്കിൽ "ശരി" എന്ന് പറയൂ, അല്ലെങ്കിൽ പേര് വീണ്ടും പറയൂ.',
    en: 'New person: {name}. Say "correct" if the name is right, or say the name again.',
  },
  askPersonName: { mr: 'या व्यक्तीचे नाव काय आहे?', hi: 'इस व्यक्ति का नाम क्या है?', ml: 'ഈ ആളുടെ പേര് എന്താണ്?', en: "What is this person's name?" },
  newBaby: { mr: 'नवीन बाळ', hi: 'नया बच्चा', ml: 'പുതിയ കുഞ്ഞ്', en: 'New baby' },
  chooseBabyOrNew: {
    mr: 'बाळ निवडा, किंवा "नवीन" म्हणा.',
    hi: 'बच्चा चुनें, या "नया" बोलें।',
    ml: 'കുഞ്ഞിനെ തിരഞ്ഞെടുക്കൂ, അല്ലെങ്കിൽ "പുതിയ" എന്ന് പറയൂ.',
    en: 'Choose the baby, or say "new".',
  },
  askMotherName: { mr: 'आईचे नाव काय आहे?', hi: 'माँ का नाम क्या है?', ml: 'അമ്മയുടെ പേര് എന്താണ്?', en: "What is the mother's name?" },
  confirmMotherName: {
    mr: 'आईचे नाव: {name}. बरोबर असल्यास "बरोबर" म्हणा, नाहीतर नाव पुन्हा सांगा.',
    hi: 'माँ का नाम: {name}। सही है तो "सही" बोलिए, वरना नाम फिर से बताइए।',
    ml: 'അമ്മയുടെ പേര്: {name}. ശരിയാണെങ്കിൽ "ശരി" എന്ന് പറയൂ, അല്ലെങ്കിൽ പേര് വീണ്ടും പറയൂ.',
    en: 'Mother\'s name: {name}. Say "correct" if it is right, or say the name again.',
  },
  askBabyDob: {
    mr: 'बाळाचा जन्म कधी झाला? उदा. "आज", "काल", "३ दिवसांपूर्वी".',
    hi: 'बच्चे का जन्म कब हुआ? जैसे "आज", "कल", "3 दिन पहले"।',
    ml: 'കുഞ്ഞ് ജനിച്ചത് എപ്പോൾ? ഉദാ. "ഇന്ന്", "ഇന്നലെ", "3 ദിവസം മുമ്പ്".',
    en: 'When was the baby born? e.g. "today", "yesterday", "3 days ago".',
  },
  askBabySex: { mr: 'मुलगा की मुलगी?', hi: 'लड़का या लड़की?', ml: 'ആൺകുട്ടിയോ പെൺകുട്ടിയോ?', en: 'Boy or girl?' },
} satisfies Record<string, Record<L, string>>;
export type MessageKey = keyof typeof MSG;

export const FIELD_LABELS: Record<CbacField, Record<L, string>> = {
  age: { mr: 'वय', hi: 'उम्र', ml: 'പ്രായം', en: 'Age' },
  sex: { mr: 'लिंग', hi: 'लिंग', ml: 'ലിംഗം', en: 'Sex' },
  tobacco: { mr: 'तंबाखू', hi: 'तंबाकू', ml: 'പുകയില', en: 'Tobacco' },
  alcoholDaily: { mr: 'दारू', hi: 'शराब', ml: 'മദ്യം', en: 'Alcohol' },
  waistCm: { mr: 'कंबर', hi: 'कमर', ml: 'അരവണ്ണം', en: 'Waist' },
  exercise150: { mr: 'व्यायाम', hi: 'व्यायाम', ml: 'വ്യായാമം', en: 'Exercise' },
  familyHistory: { mr: 'कौटुंबिक इतिहास', hi: 'पारिवारिक इतिहास', ml: 'കുടുംബ ചരിത്രം', en: 'Family history' },
  symptoms: { mr: 'लक्षणे', hi: 'लक्षण', ml: 'ലക്ഷണങ്ങൾ', en: 'Symptoms' },
};

export const DANGER_LABELS: Record<DangerSign, Record<L, string>> = {
  notFeeding: { mr: 'नीट दूध पीत नाही', hi: 'ठीक से दूध नहीं पी रहा', ml: 'പാൽ കുടിക്കുന്നില്ല', en: 'Not feeding well' },
  cold: { mr: 'अंग थंड', hi: 'शरीर ठंडा', ml: 'ശരീരം തണുത്തിരിക്കുന്നു', en: 'Cold to touch' },
  fever: { mr: 'ताप', hi: 'बुखार', ml: 'പനി', en: 'Fever' },
  fastBreathing: { mr: 'जलद किंवा अवघड श्वास', hi: 'तेज़ या कठिन सांस', ml: 'വേഗത്തിലുള്ള ശ്വാസം', en: 'Fast or difficult breathing' },
  chestIndrawing: { mr: 'छाती आत ओढली जाते', hi: 'छाती अंदर धंसती है', ml: 'നെഞ്ച് ഉള്ളിലേക്ക് വലിയുന്നു', en: 'Chest indrawing' },
  convulsions: { mr: 'झटके', hi: 'झटके', ml: 'ജന്നി', en: 'Convulsions' },
  lethargic: { mr: 'सुस्त / बेशुद्ध', hi: 'सुस्त / बेहोश', ml: 'തളർച്ച / ബോധമില്ല', en: 'Lethargic or unconscious' },
  jaundice: { mr: 'तळवे पिवळे', hi: 'हथेली-तलवे पीले', ml: 'മഞ്ഞപ്പിത്തം', en: 'Yellow palms or soles' },
  cordInfection: { mr: 'नाळ लाल / पू', hi: 'नाल लाल / मवाद', ml: 'പൊക്കിൾ ചുവപ്പ് / പഴുപ്പ്', en: 'Cord red or pus' },
  vomiting: { mr: 'उलट्या', hi: 'उल्टी', ml: 'ഛർദ്ദി', en: 'Vomiting' },
  diarrhoeaBlood: { mr: 'जुलाब / संडासात रक्त', hi: 'दस्त / टट्टी में खून', ml: 'വയറിളക്കം / മലത്തിൽ രക്തം', en: 'Diarrhoea or blood in stool' },
  skinPustules: { mr: 'त्वचेवर फोड', hi: 'त्वचा पर फुंसी', ml: 'ചർമ്മത്തിൽ കുരു', en: 'Skin pustules' },
  bleeding: { mr: 'रक्तस्त्राव', hi: 'खून बहना', ml: 'രക്തസ്രാവം', en: 'Bleeding' },
};

export const CHECK_LABELS: Record<NewbornCheck, Record<L, string>> = {
  temperature: { mr: 'तापमान', hi: 'तापमान', ml: 'താപനില', en: 'Temperature' },
  feeding: { mr: 'स्तनपान', hi: 'स्तनपान', ml: 'മുലയൂട്ടൽ', en: 'Feeding' },
  breathing: { mr: 'श्वास', hi: 'सांस', ml: 'ശ്വസനം', en: 'Breathing' },
  cord: { mr: 'नाळ', hi: 'नाल', ml: 'പൊക്കിൾക്കൊടി', en: 'Cord' },
};

export const SYMPTOM_LABELS: Record<Symptom, Record<L, string>> = {
  cough2w: { mr: '2 आठवड्यांहून जास्त खोकला', hi: '2 हफ़्ते से ज़्यादा खांसी', ml: '2 ആഴ്ചയിലധികം ചുമ', en: 'Cough over 2 weeks' },
  fever: { mr: 'ताप', hi: 'बुखार', ml: 'പനി', en: 'Fever' },
  bloodSputum: { mr: 'थुंकीत रक्त', hi: 'बलगम में खून', ml: 'കഫത്തിൽ രക്തം', en: 'Blood in sputum' },
  weightLoss: { mr: 'वजन कमी', hi: 'वज़न घटना', ml: 'ഭാരം കുറയൽ', en: 'Weight loss' },
  nightSweats: { mr: 'रात्री घाम', hi: 'रात को पसीना', ml: 'രാത്രി വിയർപ്പ്', en: 'Night sweats' },
  breathless: { mr: 'धाप', hi: 'सांस फूलना', ml: 'ശ്വാസംമുട്ടൽ', en: 'Breathlessness' },
};

export const LANG_NAMES: Record<Lang, Record<L, string>> = {
  mr: { mr: 'मराठी', hi: 'मराठी', ml: 'മറാത്തി', en: 'Marathi' },
  hi: { mr: 'हिंदी', hi: 'हिंदी', ml: 'ഹിന്ദി', en: 'Hindi' },
  ml: { mr: 'मल्याळम', hi: 'मलयालम', ml: 'മലയാളം', en: 'Malayalam' },
};

const WORDS = {
  yes: { mr: 'हो', hi: 'हाँ', ml: 'ഉണ്ട്', en: 'Yes' },
  no: { mr: 'नाही', hi: 'नहीं', ml: 'ഇല്ല', en: 'No' },
  never: { mr: 'कधीच नाही', hi: 'कभी नहीं', ml: 'ഒരിക്കലുമില്ല', en: 'Never' },
  sometimes: { mr: 'कधी कधी', hi: 'कभी-कभी', ml: 'ചിലപ്പോൾ', en: 'Sometimes' },
  daily: { mr: 'रोज', hi: 'रोज़', ml: 'ദിവസവും', en: 'Daily' },
  male: { mr: 'पुरुष', hi: 'पुरुष', ml: 'പുരുഷൻ', en: 'Male' },
  female: { mr: 'स्त्री', hi: 'महिला', ml: 'സ്ത്രീ', en: 'Female' },
  boy: { mr: 'मुलगा', hi: 'लड़का', ml: 'ആൺകുട്ടി', en: 'Boy' },
  girl: { mr: 'मुलगी', hi: 'लड़की', ml: 'പെൺകുട്ടി', en: 'Girl' },
  none: { mr: 'काही नाही', hi: 'कुछ नहीं', ml: 'ഒന്നുമില്ല', en: 'None' },
  years: { mr: 'वर्षे', hi: 'साल', ml: 'വയസ്സ്', en: 'years' },
  cm: { mr: 'सेमी', hi: 'सेमी', ml: 'സെ.മീ', en: 'cm' },
  unknown: { mr: '—', hi: '—', ml: '—', en: '—' },
} satisfies Record<string, Record<L, string>>;
export type WordKey = keyof typeof WORDS;

export function word(lang: L, key: WordKey): string {
  return WORDS[key][lang];
}

function fill(template: string, params: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (_, k: string) => String(params[k] ?? ''));
}

function both(table: Record<L, string>, lang: Lang, params: Record<string, string | number>, glossParams = params): Spoken {
  return { text: fill(table[lang], params), gloss: fill(table.en, glossParams) };
}

export function message(lang: Lang, key: MessageKey, params: Record<string, string | number> = {}, glossParams = params): Spoken {
  return both(MSG[key], lang, params, glossParams);
}

export function askField(lang: Lang, field: CbacField, name: string | null): Spoken {
  return both(ASK[field], lang, { name: name ?? MSG.thisPerson[lang] }, { name: name ?? MSG.thisPerson.en });
}

/** Formats a field value as she would say it: "92 सेमी", "रोज", "हो". */
export function formatValue(lang: L, field: CbacField, value: CbacValues[CbacField]): string {
  if (value === null) return WORDS.unknown[lang];
  if (field === 'age') return `${String(value)} ${WORDS.years[lang]}`;
  if (field === 'waistCm') return `${String(value)} ${WORDS.cm[lang]}`;
  if (typeof value === 'boolean') return WORDS[value ? 'yes' : 'no'][lang];
  if (Array.isArray(value)) return value.length === 0 ? WORDS.none[lang] : value.map((s) => SYMPTOM_LABELS[s][lang]).join(', ');
  return WORDS[value as Tobacco | 'male' | 'female'][lang];
}

export function confirmValuePrompt(lang: Lang, field: CbacField, value: CbacValues[CbacField]): Spoken {
  return message(lang, 'confirmValue', { value: formatValue(lang, field, value) }, { value: formatValue('en', field, value) });
}

export function outOfRangePrompt(lang: Lang, field: CbacField, heard: number): Spoken {
  return message(
    lang,
    'outOfRange',
    { value: heard, field: FIELD_LABELS[field][lang] },
    { value: heard, field: FIELD_LABELS[field].en },
  );
}

export function switchLangPrompt(current: Lang, target: Lang): Spoken {
  return message(current, 'switchLang', { lang: LANG_NAMES[target][current] }, { lang: LANG_NAMES[target].en });
}

/** The whole CBAC entry read back, field by field, then the score. */
export function readBackCbac(lang: Lang, name: string | null, v: CbacValues, score: CbacScore): Spoken {
  const build = (l: L) => {
    const parts = CBAC_FIELDS.map((f) => `${FIELD_LABELS[f][l]}: ${formatValue(l, f, v[f])}`);
    const head = name ? `${name}. ` : '';
    const tail = fill(MSG.score[l], { score: score.total }) + (score.refer ? `. ${MSG.refer[l]}` : '');
    return `${head}${parts.join('. ')}. ${tail}.`;
  };
  return { text: build(lang), gloss: build('en') };
}

export function readBackNewborn(lang: Lang, note: string, signs: readonly DangerSign[], unchecked: readonly NewbornCheck[]): Spoken {
  const build = (l: L) => {
    const s = signs.length
      ? fill(MSG.dangerFound[l], { signs: signs.map((x) => DANGER_LABELS[x][l]).join(', ') })
      : MSG.noDanger[l];
    const c = unchecked.length ? ` ${fill(MSG.notChecked[l], { checks: unchecked.map((x) => CHECK_LABELS[x][l]).join(', ') })}` : '';
    return `${l === lang && note.trim() ? `${note}. ` : ''}${s}${c}`;
  };
  return { text: build(lang), gloss: build('en') };
}
