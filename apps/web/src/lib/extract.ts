import {
  assembleCbacExtraction, assembleNewbornExtraction, detectLanguageByScript, ruleExtractCbac, ruleExtractNewborn,
  type Beneficiary, type CbacFields, type ExtractCbacResponse, type ExtractNewbornResponse, type Lang,
} from '@asha/shared';
import { api, OfflineError } from './api';

/** Server extraction, or the same shared rules on the phone when there is no network. */
export async function extractCbac(input: { transcript: string; lang: Lang; beneficiary?: Beneficiary; mode?: 'initial' | 'correction'; currentForm?: CbacFields }): Promise<{ ext: ExtractCbacResponse; offline: boolean }> {
  const mode = input.mode ?? 'initial';
  try {
    const ext = await api<ExtractCbacResponse>('/extract/cbac', {
      body: { transcript: input.transcript, lang: input.lang, mode, currentForm: input.currentForm, beneficiaryId: input.beneficiary?.id, sex: input.beneficiary?.sex },
    });
    return { ext, offline: false };
  } catch (e) {
    if (!(e instanceof OfflineError)) throw e;
    const detected = detectLanguageByScript(input.transcript) ?? input.lang;
    const out = ruleExtractCbac(input.transcript, detected, { correction: mode === 'correction' });
    return {
      ext: assembleCbacExtraction(out, { transcript: input.transcript, lang: input.lang, mode, currentForm: input.currentForm, sex: input.beneficiary?.sex }),
      offline: true,
    };
  }
}

export async function extractNewborn(input: { transcript: string; lang: Lang; beneficiary: Beneficiary }): Promise<{ ext: ExtractNewbornResponse; offline: boolean }> {
  try {
    const ext = await api<ExtractNewbornResponse>('/extract/newborn', { body: { transcript: input.transcript, lang: input.lang, beneficiaryId: input.beneficiary.id } });
    return { ext, offline: false };
  } catch (e) {
    if (!(e instanceof OfflineError)) throw e;
    const out = ruleExtractNewborn(input.transcript, detectLanguageByScript(input.transcript) ?? input.lang);
    return { ext: assembleNewbornExtraction(out, input), offline: true };
  }
}
