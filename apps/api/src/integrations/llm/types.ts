// The one capability the review pipeline needs from a language model. Each
// provider implements it, so swapping providers never touches the pipeline.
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
