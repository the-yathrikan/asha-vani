import type { FastifyBaseLogger } from 'fastify';
import type { ZodType } from 'zod';
import type { LlmAdapter, LlmRequest } from '../adapters/llm';
import { RulesLlm } from '../adapters/llm';

const rules = new RulesLlm();

/**
 * Calls the LLM within a total time budget (default 6 s), retries once when the
 * output fails the Zod schema, and falls back to the shared rule extractor if the
 * LLM times out or keeps failing, so the worker is never left without a form.
 */
export async function generateValidated<T>(
  llm: LlmAdapter,
  schema: ZodType<T>,
  req: Omit<LlmRequest, 'signal'>,
  timeoutMs: number,
  log: FastifyBaseLogger,
): Promise<{ data: T; engine: string }> {
  const deadline = Date.now() + timeoutMs;
  for (let attempt = 1; attempt <= 2; attempt++) {
    const remaining = deadline - Date.now();
    if (remaining <= 0) break;
    try {
      const raw = await llm.generateJson({ ...req, signal: AbortSignal.timeout(remaining) });
      const parsed = schema.safeParse(raw);
      if (parsed.success) return { data: parsed.data, engine: llm.name };
      log.warn({ task: req.task, attempt, issues: parsed.error.issues.length }, 'llm_schema_failure');
    } catch (e) {
      const err = e as Error;
      log.warn({ task: req.task, attempt, error: err.name }, 'llm_call_failed');
      if (!(err instanceof SyntaxError)) break; // timeouts / HTTP errors: no retry, fall back
    }
  }
  log.warn({ task: req.task }, 'llm_fallback_rules');
  return { data: schema.parse(await rules.generateJson({ ...req, signal: AbortSignal.timeout(1000) })), engine: 'rules-fallback' };
}
