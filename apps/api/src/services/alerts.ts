import type { FastifyBaseLogger } from 'fastify';
import type { SmsAdapter, SmsMessage } from '../adapters/sms';
import type { Repo } from '../repo/types';

export const SMS_BACKOFF_MS = [2_000, 8_000, 30_000];

/**
 * First attempt inline (so the ASHA sees "ANM alerted" when it works), then retries with
 * backoff in the background. In production, move retries to a durable queue (e.g. Cloud Tasks)
 * because the container is stateless.
 */
export async function sendAlertSms(
  repo: Repo, sms: SmsAdapter, alertId: string, msg: SmsMessage, log: FastifyBaseLogger,
  backoff: readonly number[] = SMS_BACKOFF_MS,
): Promise<'sent' | 'queued' | 'failed'> {
  const attempt = async (n: number): Promise<boolean> => {
    try {
      const r = await sms.send(msg, AbortSignal.timeout(4_000));
      await repo.updateAlert(alertId, { status: 'sent', attempts: n, providerId: r.providerId, lastError: null });
      return true;
    } catch (e) {
      const last = n > backoff.length;
      await repo.updateAlert(alertId, { status: last ? 'failed' : 'queued', attempts: n, lastError: (e as Error).message.slice(0, 200) });
      log.warn({ alertId, attempt: n }, 'sms_send_failed');
      return false;
    }
  };
  if (await attempt(1)) return 'sent';
  if (backoff.length === 0) return 'failed';
  const retry = (n: number) => {
    setTimeout(() => {
      void attempt(n).then((ok) => {
        if (!ok && n <= backoff.length) retry(n + 1);
      });
    }, backoff[n - 2]).unref();
  };
  retry(2);
  return 'queued';
}
