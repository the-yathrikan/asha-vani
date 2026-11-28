import type { Lang } from '@asha/shared';
import { ruleExtractCbac, ruleExtractNewborn, detectLanguageByScript } from '@asha/shared';

export type LlmTask = 'cbac' | 'cbac_correction' | 'newborn';

export interface LlmRequest {
  task: LlmTask;
  system: string;
  user: string;
  /** JSON schema produced by zod-to-json-schema from the shared Zod schema. */
  jsonSchema: object;
  /** Raw inputs, for adapters that do not read prompts (the rules adapter). */
  input: { transcript: string; lang: Lang };
  signal: AbortSignal;
}

export interface LlmAdapter {
  readonly name: string;
  generateJson(req: LlmRequest): Promise<unknown>;
}

/** Deterministic, offline-capable extractor from packages/shared. Used in dev, tests and as a fallback. */
export class RulesLlm implements LlmAdapter {
  readonly name = 'rules';
  async generateJson(req: LlmRequest): Promise<unknown> {
    const lang = detectLanguageByScript(req.input.transcript) ?? req.input.lang;
    if (req.task === 'newborn') return ruleExtractNewborn(req.input.transcript, lang);
    return ruleExtractCbac(req.input.transcript, lang, { correction: req.task === 'cbac_correction' });
  }
}

/**
 * Any OpenAI-compatible chat completions endpoint. Deploy against a provider that
 * processes data in India (configured by LLM_BASE_URL). temperature 0, JSON schema output.
 */
export class OpenAiCompatibleLlm implements LlmAdapter {
  readonly name = 'openai-compatible';
  constructor(
    private readonly opts: { baseUrl: string; apiKey: string; model: string; authHeader: string; fetchImpl?: typeof fetch },
  ) {}

  async generateJson(req: LlmRequest): Promise<unknown> {
    const f = this.opts.fetchImpl ?? fetch;
    const auth = this.opts.authHeader.toLowerCase() === 'authorization' ? `Bearer ${this.opts.apiKey}` : this.opts.apiKey;
    const res = await f(`${this.opts.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      signal: req.signal,
      headers: { 'content-type': 'application/json', [this.opts.authHeader]: auth },
      body: JSON.stringify({
        model: this.opts.model,
        temperature: 0,
        messages: [
          { role: 'system', content: req.system },
          { role: 'user', content: req.user },
        ],
        response_format: { type: 'json_schema', json_schema: { name: req.task, schema: req.jsonSchema } },
      }),
    });
    if (!res.ok) throw new Error(`LLM HTTP ${res.status}`);
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    if (typeof content !== 'string') throw new SyntaxError('LLM returned no content');
    return JSON.parse(content.replace(/^```(?:json)?\s*|\s*```$/g, ''));
  }
}
