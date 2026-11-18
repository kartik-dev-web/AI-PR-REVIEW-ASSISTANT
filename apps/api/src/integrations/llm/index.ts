// Chooses the LLM client from configuration.
import type { Env } from '../../config/env.js';
import { createAnthropicClient } from './anthropic.js';
import { createOpenAiCompatibleClient } from './openai-compatible.js';
import type { LlmClient } from './types.js';

export function createLlmClient(env: Env): LlmClient {
  if (env.LLM_PROVIDER === 'anthropic') {
    return createAnthropicClient({ apiKey: env.LLM_API_KEY, model: env.LLM_MODEL });
  }
  return createOpenAiCompatibleClient({
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
  });
}
