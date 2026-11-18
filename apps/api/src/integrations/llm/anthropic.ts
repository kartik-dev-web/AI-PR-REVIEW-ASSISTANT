// LLM client for Claude, using the official Anthropic SDK.
import Anthropic from '@anthropic-ai/sdk';
import {
  LlmOutputError,
  llmRequestError,
  PermanentReviewError,
} from '../../errors/review-errors.js';
import { LLM_TIMEOUT_MS, type LlmClient } from './types.js';

// Thinking tokens count against this limit, so it is generous even though the
// review JSON itself is small.
const MAX_TOKENS = 16_000;

export function createAnthropicClient(config: { apiKey: string; model: string }): LlmClient {
  // Retries are left to BullMQ so the whole retry policy lives in one place
  // and its attempts are visible on the review.
  const client = new Anthropic({ apiKey: config.apiKey, timeout: LLM_TIMEOUT_MS, maxRetries: 0 });

  return {
    async complete({ system, user }) {
      try {
        const response = await client.messages.create({
          model: config.model,
          max_tokens: MAX_TOKENS,
          system,
          messages: [{ role: 'user', content: user }],
        });

        if (response.stop_reason === 'refusal') {
          throw new PermanentReviewError('The model declined to review this diff');
        }
        if (response.stop_reason === 'max_tokens') {
          throw new LlmOutputError('The model ran out of tokens before finishing the review');
        }

        const text = response.content
          .flatMap((block) => (block.type === 'text' ? [block.text] : []))
          .join('');
        return {
          text,
          model: response.model,
          inputTokens: response.usage.input_tokens,
          outputTokens: response.usage.output_tokens,
        };
      } catch (err) {
        if (err instanceof Anthropic.APIError) {
          const status: unknown = err.status;
          throw llmRequestError(typeof status === 'number' ? status : undefined, err.message);
        }
        throw err;
      }
    },
  };
}
