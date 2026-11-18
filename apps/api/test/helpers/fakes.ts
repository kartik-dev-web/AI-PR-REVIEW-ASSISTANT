// In-memory stand-ins for the two external services the worker talks to, so
// integration tests exercise our own code end to end without network calls.
import { vi } from 'vitest';
import type {
  GithubClient,
  PullRequestFile,
  PullRequestRef,
  PullRequestSnapshot,
} from '../../src/integrations/github.js';
import type { LlmClient } from '../../src/integrations/llm/types.js';
import { ReviewModel } from '../../src/models/review.model.js';
import { reviewQueue } from '../../src/queue/review.queue.js';

export const DEFAULT_SHA = 'a1b2c3d4e5f6';

export const REVIEWABLE_FILE: PullRequestFile = {
  filename: 'src/auth.ts',
  patch: ['@@ -1,2 +1,3 @@', ' export function login() {', '+  rateLimit();', ' }'].join('\n'),
};

export const REVIEW_JSON = JSON.stringify({
  summary: 'Adds rate limiting to login.',
  risk: 'medium',
  score: 78,
  issues: [
    {
      file: 'src/auth.ts',
      line: 2,
      severity: 'medium',
      category: 'security',
      comment: 'The limiter is not keyed per user.',
      suggestion: 'Key the limiter on the account name.',
    },
  ],
});

export function createFakeGithub(overrides: Partial<PullRequestSnapshot> = {}) {
  // Tests change this object to simulate the pull request moving on.
  const snapshot: PullRequestSnapshot = {
    headSha: DEFAULT_SHA,
    state: 'open',
    files: [REVIEWABLE_FILE],
    ...overrides,
  };
  const comments = new Map<number, string>();
  let nextCommentId = 1000;

  const client = {
    getPullRequest: vi.fn((_ref: PullRequestRef) => Promise.resolve(snapshot)),
    findSummaryComment: vi.fn((_ref: PullRequestRef, marker: string) => {
      const found = [...comments].find(([, body]) => body.includes(marker));
      return Promise.resolve(found ? found[0] : null);
    }),
    createComment: vi.fn((_ref: PullRequestRef, body: string) => {
      const id = nextCommentId++;
      comments.set(id, body);
      return Promise.resolve(id);
    }),
    updateComment: vi.fn((_ref: PullRequestRef, id: number, body: string) => {
      if (!comments.has(id)) return Promise.resolve(false);
      comments.set(id, body);
      return Promise.resolve(true);
    }),
  } satisfies GithubClient;

  return { client, snapshot, comments };
}

export function createFakeLlm(text = REVIEW_JSON) {
  return {
    complete: vi.fn<LlmClient['complete']>().mockResolvedValue({
      text,
      model: 'fake-model',
      inputTokens: 1500,
      outputTokens: 400,
    }),
  } satisfies LlmClient;
}

const POLL_INTERVAL_MS = 20;
const WAIT_TIMEOUT_MS = 5_000;

// The worker runs in the background, so tests poll the database for the state
// they expect instead of sleeping for a fixed time.
export async function waitForReview(
  filter: Record<string, unknown>,
  status: string,
): Promise<NonNullable<Awaited<ReturnType<typeof findReview>>>> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  for (;;) {
    const review = await findReview(filter);
    if (review?.status === status) return review;
    if (Date.now() > deadline) {
      throw new Error(
        `Timed out waiting for status "${status}"; review is ${JSON.stringify(review)}`,
      );
    }
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

// A job moves to its final state a moment after the review document does, so a
// test that touches the job must wait for it.
export async function waitForJobState(reviewId: string, state: string): Promise<void> {
  const deadline = Date.now() + WAIT_TIMEOUT_MS;
  for (;;) {
    const job = await reviewQueue.getJob(reviewId);
    if ((await job?.getState()) === state) return;
    if (Date.now() > deadline) throw new Error(`Timed out waiting for job state "${state}"`);
    await new Promise((resolve) => setTimeout(resolve, POLL_INTERVAL_MS));
  }
}

function findReview(filter: Record<string, unknown>) {
  return ReviewModel.findOne(filter).lean();
}
