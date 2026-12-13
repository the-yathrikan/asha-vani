import type { FastifyBaseLogger } from 'fastify';
import { zodToJsonSchema } from 'zod-to-json-schema';
import {
  assembleCbacExtraction, assembleNewbornExtraction, CBAC_CORRECTION_PROMPT, CBAC_SYSTEM_PROMPT, CbacLlmOutputSchema, cbacUserPrompt,
  NEWBORN_SYSTEM_PROMPT, NewbornLlmOutputSchema, newbornUserPrompt,
  type CbacFields, type ExtractCbacResponse, type ExtractNewbornRequest, type ExtractNewbornResponse, type Sex, type Lang,
} from '@asha/shared';
import type { LlmAdapter } from '../adapters/llm';
import { AppError } from '../errors';
import { generateValidated } from './llm';

const cbacJsonSchema = zodToJsonSchema(CbacLlmOutputSchema, { $refStrategy: 'none' });
const newbornJsonSchema = zodToJsonSchema(NewbornLlmOutputSchema, { $refStrategy: 'none' });

/** "rules" and "rules-fallback" are the shared phrase rules; anything else is an LLM. */
const engineOf = (name: string) => (name.startsWith('rules') ? ('rules' as const) : ('llm' as const));

export interface CbacExtractInput {
  transcript: string;
  lang: Lang;
  mode: 'initial' | 'correction';
  currentForm?: CbacFields;
  sex?: Sex;
}

export async function extractCbac(llm: LlmAdapter, timeoutMs: number, log: FastifyBaseLogger, input: CbacExtractInput): Promise<ExtractCbacResponse> {
  const correction = input.mode === 'correction';
  if (correction && !input.currentForm) throw new AppError(400, 'VALIDATION', 'currentForm is required for a correction', 'currentForm');
  const { data: out, engine } = await generateValidated(llm, CbacLlmOutputSchema, {
    task: correction ? 'cbac_correction' : 'cbac',
    system: correction ? CBAC_CORRECTION_PROMPT : CBAC_SYSTEM_PROMPT,
    user: cbacUserPrompt(input.transcript, input.lang, input.currentForm),
    jsonSchema: cbacJsonSchema,
    input: { transcript: input.transcript, lang: input.lang },
  }, timeoutMs, log);

  return assembleCbacExtraction(out, { ...input, engine: engineOf(engine) });
}

export async function extractNewborn(llm: LlmAdapter, timeoutMs: number, log: FastifyBaseLogger, input: ExtractNewbornRequest): Promise<ExtractNewbornResponse> {
  const { data: out, engine } = await generateValidated(llm, NewbornLlmOutputSchema, {
    task: 'newborn',
    system: NEWBORN_SYSTEM_PROMPT,
    user: newbornUserPrompt(input.transcript, input.lang),
    jsonSchema: newbornJsonSchema,
    input: { transcript: input.transcript, lang: input.lang },
  }, timeoutMs, log);
  return assembleNewbornExtraction(out, { ...input, engine: engineOf(engine) });
}
