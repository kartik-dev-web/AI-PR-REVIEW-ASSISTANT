// The one capability the review pipeline needs from a language model. The
// pipeline depends on this interface rather than on a concrete client, which
// is what lets tests substitute a fake.
export interface LlmRequest {
  system: string;
  user: string;
}

export interface LlmResponse {
  text: string;
  model: string;
  inputTokens: number;
  outputTokens: number;
}

export interface LlmClient {
  complete(request: LlmRequest): Promise<LlmResponse>;
}

// A review that takes longer than this is not worth waiting for; the job is
// retried instead.
export const LLM_TIMEOUT_MS = 90_000;
