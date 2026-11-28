import type { AlertSmsVars } from '@asha/shared';

export interface SmsMessage {
  to: string;
  vars: AlertSmsVars;
  /** Full rendered text (same as the DLT template with vars filled). */
  text: string;
}
export interface SmsResult {
  providerId: string | null;
}
export interface SmsAdapter {
  readonly name: string;
  send(msg: SmsMessage, signal: AbortSignal): Promise<SmsResult>;
}

/** Development adapter: keeps messages in memory, logs nothing personal. */
export class ConsoleSms implements SmsAdapter {
  readonly name = 'console';
  readonly sent: SmsMessage[] = [];
  failNext = 0;
  async send(msg: SmsMessage): Promise<SmsResult> {
    if (this.failNext > 0) {
      this.failNext--;
      throw new Error('simulated SMS failure');
    }
    this.sent.push(msg);
    return { providerId: `console-${this.sent.length}` };
  }
}

/** MSG91 Flow API with a DLT-registered template (template id carries the sender id and DLT ids). */
export class Msg91Sms implements SmsAdapter {
  readonly name = 'msg91';
  constructor(private readonly opts: { authKey: string; templateId: string; fetchImpl?: typeof fetch }) {}
  async send(msg: SmsMessage, signal: AbortSignal): Promise<SmsResult> {
    const f = this.opts.fetchImpl ?? fetch;
    const res = await f('https://control.msg91.com/api/v5/flow', {
      method: 'POST',
      signal,
      headers: { authkey: this.opts.authKey, 'content-type': 'application/json', accept: 'application/json' },
      body: JSON.stringify({
        template_id: this.opts.templateId,
        short_url: '0',
        recipients: [{ mobiles: msg.to.replace(/^\+/, ''), ...msg.vars }],
      }),
    });
    const body = (await res.json().catch(() => ({}))) as { type?: string; message?: string };
    if (!res.ok || body.type === 'error') throw new Error(`MSG91 ${res.status}`);
    return { providerId: body.message ?? null };
  }
}
