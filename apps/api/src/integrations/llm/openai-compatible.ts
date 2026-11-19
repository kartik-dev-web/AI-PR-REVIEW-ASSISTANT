// LLM client for Gemini's OpenAI-compatible chat completions API. Any provider
// that speaks the same protocol (Groq, OpenRouter) works by changing the base URL.
import { z } from 'zod';
import { LlmOutputError, llmRequestError } from '../../errors/review-errors.js';
import { LLM_TIMEOUT_MS, type LlmClient } from './types.js';

// Low but not zero: reviews should be consistent without being repetitive.
const TEMPERATURE = 0.2;

const completionSchema = z.object({
  model: z.string().optional(),
  choices: z.array(z.object({ message: z.object({ content: z.string().nullable() }) })).min(1),
  usage: z.object({ prompt_tokens: z.number(), completion_tokens: z.number() }).optional(),
});

interface Config {
  baseUrl: string;
  apiKey: string;
  model: string;
  // Longer than the worker's limit for callers that can afford to wait, such as
  // the evaluation script measuring a slow model.
  timeoutMs?: number;
}

export function createOpenAiCompatibleClient(config: Config): LlmClient {
  const endpoint = `${config.baseUrl.replace(/\/+$/, '')}/chat/completions`;

  return {
    async complete({ system, user }) {
      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: `Bearer ${config.apiKey}` },
        // `response_format` is left out on purpose: providers disagree on which
        // modes they support, and the reply is validated with zod regardless.
        body: JSON.stringify({
          model: config.model,
          temperature: TEMPERATURE,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
        signal: AbortSignal.timeout(config.timeoutMs ?? LLM_TIMEOUT_MS),
      });

      if (!response.ok) {
        const body = await response.text();
        throw llmRequestError(response.status, body);
      }

      const parsed = completionSchema.safeParse(await response.json());
      const text = parsed.success ? parsed.data.choices[0]?.message.content : null;
      if (!parsed.success || !text) {
        throw new LlmOutputError('The LLM response contained no message content');
      }

      return {
        text,
        model: parsed.data.model ?? config.model,
        inputTokens: parsed.data.usage?.prompt_tokens ?? 0,
        outputTokens: parsed.data.usage?.completion_tokens ?? 0,
      };
    },
  };
}
