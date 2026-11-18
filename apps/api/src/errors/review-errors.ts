// Errors raised while processing a review job. They decide whether BullMQ
// retries the job: anything that is not a PermanentReviewError is retried.

// Retrying cannot help, e.g. the App lost access to the repository or the
// LLM API key is rejected. The job fails immediately.
export class PermanentReviewError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PermanentReviewError';
  }
}

// The model answered, but not with a usable review. Model output varies between
// calls, so trying again often succeeds.
export class LlmOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LlmOutputError';
  }
}

const RETRYABLE_CLIENT_STATUSES = new Set([408, 429]);

// 4xx responses mean our request or credentials are wrong, and repeating the
// same request will not change that. Timeouts, rate limits and 5xx may pass.
export function llmRequestError(status: number | undefined, message: string): Error {
  const isClientError = status !== undefined && status >= 400 && status < 500;
  if (isClientError && !RETRYABLE_CLIENT_STATUSES.has(status)) {
    return new PermanentReviewError(`LLM request rejected (${status}): ${message}`);
  }
  return new Error(`LLM request failed (${status ?? 'no response'}): ${message}`);
}
