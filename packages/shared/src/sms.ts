import type { DangerSign } from './schemas/newborn';
import { DANGER_LABELS } from './prompts';
import { initialsOf } from './translit';

/**
 * Alert SMS to the ANM. Only initials leave the system; the template text must
 * match the DLT-registered template exactly, with ##var## placeholders filled.
 */
export const ALERT_SMS_TEMPLATE = 'ASHA Vaani alert: newborn of ##initials## (visit day ##day##) has danger signs: ##signs##. Listen: ##link## - ##asha##';

export interface AlertSmsVars {
  initials: string;
  day: string;
  signs: string;
  link: string;
  asha: string;
}

export function alertSmsVars(input: { beneficiaryName: string; visitDay: number | null; signs: readonly DangerSign[]; audioUrl: string | null; ashaName: string }): AlertSmsVars {
  return {
    initials: initialsOf(input.beneficiaryName) || '-',
    day: input.visitDay === null ? '-' : String(input.visitDay),
    signs: input.signs.map((s) => DANGER_LABELS[s].en).join(', ').slice(0, 120) || '-',
    link: input.audioUrl ?? '-',
    asha: initialsOf(input.ashaName) || 'ASHA',
  };
}

export function renderAlertSms(vars: AlertSmsVars): string {
  return ALERT_SMS_TEMPLATE.replace(/##(\w+)##/g, (_, k: keyof AlertSmsVars) => vars[k]);
}

/** Offline fallback: an sms: link to the ANM with the same text prefilled. */
export function smsLink(phone: string, body: string): string {
  return `sms:${phone}?body=${encodeURIComponent(body)}`;
}
