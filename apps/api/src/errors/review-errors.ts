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

// The provider's per-day request limit is used up. Free tiers have one (Gemini's
// allows a few dozen requests per model), and retrying within minutes cannot
// help, so the review fails at once with a message that says when to retry.
export class LlmQuotaError extends PermanentReviewError {
  constructor(message: string) {
    super(message);
    this.name = 'LlmQuotaError';
  }
}

const RETRYABLE_CLIENT_STATUSES = new Set([408, 429]);

// Stored on the review and shown in the dashboard, so long provider error
// bodies are cut.
const MAX_ERROR_BODY_CHARS = 300;

// The wording differs between providers but they all say "per day", and
// Gemini adds how long until the quota comes back, e.g. "retry in 1h28m36.1s".
const DAILY_QUOTA = /per day/i;
const RETRY_HINT = /retry in ((?:\d+h)?(?:\d+m)?\d+(?:\.\d+)?s)/i;

// 4xx responses mean our request or credentials are wrong, and repeating the
// same request will not change that. Timeouts, rate limits and 5xx may pass.
export function llmRequestError(status: number | undefined, body: string): Error {
  if (status === 429 && DAILY_QUOTA.test(body)) {
    // The fractional seconds Google adds are noise in a message for people.
    const wait = RETRY_HINT.exec(body)?.[1]?.replace(/\.\d+/, '');
    return new LlmQuotaError(
      `The LLM's daily request quota is used up${wait ? `; it frees up in ${wait}` : ''}`,
    );
  }

  const message = body.slice(0, MAX_ERROR_BODY_CHARS);
  const isClientError = status !== undefined && status >= 400 && status < 500;
  if (isClientError && !RETRYABLE_CLIENT_STATUSES.has(status)) {
    return new PermanentReviewError(`LLM request rejected (${status}): ${message}`);
  }
  return new Error(`LLM request failed (${status ?? 'no response'}): ${message}`);
}
