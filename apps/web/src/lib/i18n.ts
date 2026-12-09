import type { Lang } from '@asha/shared';

/** Screen labels (spoken prompts live in packages/shared/prompts). Each has an English gloss. */
const UI = {
  appName: { mr: 'आशा वाणी', hi: 'आशा वाणी', ml: 'ആശ വാണി', en: 'ASHA Vaani' },
  chooseLang: { mr: 'भाषा निवडा', hi: 'भाषा चुनें', ml: 'ഭാഷ തിരഞ്ഞെടുക്കുക', en: 'Choose language' },
  mobile: { mr: 'मोबाईल नंबर', hi: 'मोबाइल नंबर', ml: 'മൊബൈൽ നമ്പർ', en: 'Mobile number' },
  sendOtp: { mr: 'OTP पाठवा', hi: 'OTP भेजें', ml: 'OTP അയയ്ക്കുക', en: 'Send OTP' },
  otp: { mr: 'OTP टाका', hi: 'OTP डालें', ml: 'OTP നൽകുക', en: 'Enter OTP' },
  login: { mr: 'लॉगिन', hi: 'लॉगिन', ml: 'ലോഗിൻ', en: 'Log in' },
  tapToSpeak: { mr: 'बोलण्यासाठी दाबा', hi: 'बोलने के लिए दबाएं', ml: 'സംസാരിക്കാൻ അമർത്തുക', en: 'Tap and speak' },
  listening: { mr: 'ऐकत आहे…', hi: 'सुन रहा है…', ml: 'കേൾക്കുന്നു…', en: 'Listening…' },
  thinking: { mr: 'समजून घेत आहे…', hi: 'समझ रहा है…', ml: 'മനസ്സിലാക്കുന്നു…', en: 'Understanding…' },
  cbac: { mr: 'CBAC तपासणी', hi: 'CBAC जांच', ml: 'CBAC പരിശോധന', en: 'CBAC screening' },
  newborn: { mr: 'नवजात भेट', hi: 'नवजात विज़िट', ml: 'നവജാത സന്ദർശനം', en: 'Newborn visit' },
  dueToday: { mr: 'आज करायचे', hi: 'आज के काम', ml: 'ഇന്ന് ചെയ്യേണ്ടവ', en: 'Due today' },
  nothingDue: { mr: 'आज काही नाही', hi: 'आज कुछ नहीं', ml: 'ഇന്ന് ഒന്നുമില്ല', en: 'Nothing due today' },
  due: { mr: 'बाकी', hi: 'बाकी', ml: 'ബാക്കി', en: 'Due' },
  visitDay: { mr: 'भेट दिवस', hi: 'विज़िट दिन', ml: 'സന്ദർശന ദിവസം', en: 'Visit day' },
  retry: { mr: 'पुन्हा प्रयत्न', hi: 'फिर कोशिश करें', ml: 'വീണ്ടും ശ്രമിക്കുക', en: 'Retry' },
  typeInstead: { mr: 'टाइप करा', hi: 'टाइप करें', ml: 'ടൈപ്പ് ചെയ്യുക', en: 'Type or dictate (Wispr Flow)' },
  useTyped: { mr: 'हे वापरा', hi: 'यह इस्तेमाल करें', ml: 'ഇത് ഉപയോഗിക്കുക', en: 'Use this' },
  correct: { mr: 'बरोबर', hi: 'सही', ml: 'ശരി', en: 'Correct' },
  speakCorrection: { mr: 'दुरुस्ती सांगा', hi: 'सुधार बोलें', ml: 'തിരുത്തൽ പറയുക', en: 'Speak correction' },
  recordAgain: { mr: 'पुन्हा रेकॉर्ड', hi: 'फिर से रिकॉर्ड', ml: 'വീണ്ടും റെക്കോർഡ്', en: 'Record again' },
  alertAnm: { mr: 'ANM ला कळवा', hi: 'ANM को सूचना', ml: 'ANM-നെ അറിയിക്കുക', en: 'Alert ANM' },
  anmAlerts: { mr: 'ANM सूचना', hi: 'ANM अलर्ट', ml: 'ANM അലേർട്ടുകൾ', en: 'ANM Alerts' },
  noAlerts: { mr: 'अजून कोणतीही सूचना नाही', hi: 'अभी कोई अलर्ट नहीं', ml: 'ഇതുവരെ അലേർട്ടുകളില്ല', en: 'No alerts yet' },
  notChecked: { mr: 'तपासले नाही', hi: 'जांच नहीं हुई', ml: 'പരിശോധിച്ചില്ല', en: 'Not checked' },
  confirmSign: { mr: 'हे लक्षण आहे का?', hi: 'क्या यह लक्षण है?', ml: 'ഈ ലക്ഷണം ഉണ്ടോ?', en: 'Is this sign present?' },
  noneOfThese: { mr: 'यापैकी कोणी नाही', hi: 'इनमें से कोई नहीं', ml: 'ഇവരാരുമല്ല', en: 'None of these' },
  back: { mr: 'मागे', hi: 'वापस', ml: 'തിരികെ', en: 'Back' },
  home: { mr: 'मुख्य पान', hi: 'होम', ml: 'ഹോം', en: 'Home' },
  speed: { mr: 'वाचण्याचा वेग', hi: 'पढ़ने की गति', ml: 'വായന വേഗം', en: 'Read-back speed' },
  slow: { mr: 'हळू', hi: 'धीमा', ml: 'പതുക്കെ', en: 'Slow' },
  normal: { mr: 'सामान्य', hi: 'सामान्य', ml: 'സാധാരണ', en: 'Normal' },
  fast: { mr: 'जलद', hi: 'तेज़', ml: 'വേഗം', en: 'Fast' },
  pendingSync: { mr: 'फोनवर जतन, नंतर पाठवू', hi: 'फ़ोन पर सेव, बाद में भेजेंगे', ml: 'ഫോണിൽ സേവ്, പിന്നീട് അയയ്ക്കും', en: 'Saved on phone, will sync' },
  offline: { mr: 'इंटरनेट नाही', hi: 'इंटरनेट नहीं', ml: 'ഇന്റർനെറ്റ് ഇല്ല', en: 'Offline' },
  done: { mr: 'पूर्ण', hi: 'पूरा', ml: 'പൂർത്തിയായി', en: 'Done' },
  logout: { mr: 'बाहेर पडा', hi: 'लॉगआउट', ml: 'ലോഗൗട്ട്', en: 'Log out' },
  ok: { mr: 'ठीक', hi: 'ठीक', ml: 'ശരി', en: 'OK' },
  heard: { mr: 'ऐकले', hi: 'सुना', ml: 'കേട്ടത്', en: 'Heard' },
  chooseBaby: { mr: 'बाळ निवडा', hi: 'बच्चा चुनें', ml: 'കുഞ്ഞിനെ തിരഞ്ഞെടുക്കുക', en: 'Choose baby' },
  wrongOtp: { mr: 'OTP चुकीचा', hi: 'OTP गलत है', ml: 'OTP തെറ്റാണ്', en: 'Wrong OTP' },
  error: { mr: 'काहीतरी चुकले', hi: 'कुछ गलत हुआ', ml: 'എന്തോ തെറ്റി', en: 'Something went wrong' },
  clear: { mr: 'खोडा', hi: 'मिटाएं', ml: 'മായ്ക്കുക', en: 'Clear' },
};
export type UiKey = keyof typeof UI;

export function ui(lang: Lang, key: UiKey): { text: string; gloss: string } {
  return { text: UI[key][lang], gloss: UI[key].en };
}
