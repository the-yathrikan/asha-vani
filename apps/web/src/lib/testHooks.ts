import type { Spoken } from '@asha/shared';
import { FAKE_SPEECH } from './config';

interface Utterance {
  text: string;
  confidence: number;
  snrDb: number;
}

/** Test-only bridge (enabled by ?fake=1): scripted speech in, spoken prompts out. */
class TestHooks {
  readonly spoken: (Spoken & { lang: string })[] = [];
  listening = false;
  private queue: Utterance[] = [];
  private waiter: ((u: Utterance | null) => void) | null = null;

  say(text: string, opts: { confidence?: number; snrDb?: number } = {}) {
    const u = { text, confidence: opts.confidence ?? 0.92, snrDb: opts.snrDb ?? 30 };
    if (this.waiter) {
      const w = this.waiter;
      this.waiter = null;
      w(u);
    } else this.queue.push(u);
  }

  nextUtterance(signal?: AbortSignal): Promise<Utterance | null> {
    const queued = this.queue.shift();
    if (queued) return Promise.resolve(queued);
    this.listening = true;
    document.body.dataset.listening = 'true';
    return new Promise((resolve) => {
      const finish = (u: Utterance | null) => {
        this.listening = false;
        delete document.body.dataset.listening;
        resolve(u);
      };
      this.waiter = finish;
      signal?.addEventListener('abort', () => {
        if (this.waiter === finish) this.waiter = null;
        finish(null);
      });
    });
  }
}

export const testHooks = new TestHooks();
if (FAKE_SPEECH) (window as unknown as { __ashaTest: TestHooks }).__ashaTest = testHooks;
