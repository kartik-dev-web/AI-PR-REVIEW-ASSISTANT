// Webhook to queue to worker to PR comment, against real MongoDB and Redis
// with GitHub and the LLM faked.
import type { Worker } from 'bullmq';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../helpers/api.js';
import { PermanentReviewError } from '../../src/errors/review-errors.js';
import type { GithubClient } from '../../src/integrations/github.js';
import type { LlmClient } from '../../src/integrations/llm/types.js';
import { logger } from '../../src/lib/logger.js';
import { reviewEvents } from '../../src/lib/review-events.js';
import { startReviewWorker } from '../../src/queue/review.worker.js';
import { SUMMARY_MARKER } from '../../src/services/comment.service.js';
import { createReviewService } from '../../src/services/review.service.js';
import {
  createFakeGithub,
  createFakeLlm,
  DEFAULT_SHA,
  REVIEWABLE_FILE,
  waitForReview,
} from '../helpers/fakes.js';
import { deliverWebhook, pullRequestEvent } from '../helpers/github-webhook.js';

const app = createTestApp();
let worker: Worker | undefined;
const stops: (() => void)[] = [];

function runWorker(github: GithubClient, llm: LlmClient): void {
  worker = startReviewWorker(createReviewService({ github, llm }));
}

function pushedEvent(sha: string) {
  const event = pullRequestEvent();
  return pullRequestEvent({
    action: 'synchronize',
    pull_request: { ...event.pull_request, head: { sha } },
  });
}

afterEach(async () => {
  await worker?.close();
  worker = undefined;
  for (const stop of stops.splice(0)) stop();
  vi.restoreAllMocks();
});

// Collects every live update published while a test runs, written as the
// status and, when there is one, the pipeline stage: "processing:analyzing".
async function recordUpdates(): Promise<string[]> {
  const updates: string[] = [];
  stops.push(
    await reviewEvents.subscribe((item) => {
      updates.push(item.stage ? `${item.status}:${item.stage}` : item.status);
    }),
  );
  return updates;
}

// What one attempt that gets as far as the model looks like from outside.
const FULL_RUN = ['processing:fetching', 'processing:redacting', 'processing:analyzing'];

describe('live updates', () => {
  it('announces each stage of a review so dashboards can follow along', async () => {
    const updates = await recordUpdates();
    runWorker(createFakeGithub().client, createFakeLlm());

    await deliverWebhook(app, pullRequestEvent());
    await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    await vi.waitFor(() => {
      expect(updates).toEqual(['queued', ...FULL_RUN, 'processing:posting', 'completed']);
    });
  });

  it('announces a skipped review, which never gets past the diff', async () => {
    const updates = await recordUpdates();
    runWorker(createFakeGithub({ state: 'closed' }).client, createFakeLlm());

    await deliverWebhook(app, pullRequestEvent());
    await waitForReview({ headSha: DEFAULT_SHA }, 'skipped');

    await vi.waitFor(() => {
      expect(updates).toEqual(['queued', 'processing:fetching', 'skipped']);
    });
  });

  it('announces a retry as queued again, remembering where it stopped, and a final failure', async () => {
    const updates = await recordUpdates();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValue(new Error('LLM request failed (503): overloaded'));
    runWorker(createFakeGithub().client, llm);

    await deliverWebhook(app, pullRequestEvent());
    await waitForReview({ headSha: DEFAULT_SHA }, 'failed');

    await vi.waitFor(() => {
      expect(updates).toEqual([
        'queued',
        ...FULL_RUN,
        'queued:analyzing',
        ...FULL_RUN,
        'queued:analyzing',
        ...FULL_RUN,
        'failed:analyzing',
      ]);
    });
  });

  it('starts a retry at the last stage when the model has already answered', async () => {
    const updates = await recordUpdates();
    const github = createFakeGithub();
    github.client.createComment.mockRejectedValueOnce(new Error('GitHub is down'));
    runWorker(github.client, createFakeLlm());

    await deliverWebhook(app, pullRequestEvent());
    await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    await vi.waitFor(() => {
      expect(updates).toEqual([
        'queued',
        ...FULL_RUN,
        'processing:posting',
        'queued:posting',
        'processing:posting',
        'completed',
      ]);
    });
  });

  it('keeps working when announcing fails', async () => {
    vi.spyOn(reviewEvents, 'publish').mockRejectedValue(new Error('Redis is down'));
    runWorker(createFakeGithub().client, createFakeLlm());

    await deliverWebhook(app, pullRequestEvent());

    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');
    expect(review.attempts).toBe(1);
  });
});

describe('review flow', () => {
  it('reviews a pull request and posts one summary comment', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    // A finished review is no longer anywhere in the pipeline.
    expect(review.stage).toBeUndefined();
    expect(review.stageAt).toBeUndefined();
    expect(review).toMatchObject({
      attempts: 1,
      model: 'fake-model',
      inputTokens: 1500,
      outputTokens: 400,
      filesReviewed: 1,
      result: { risk: 'medium', score: 78 },
    });
    expect(review.result?.issues).toHaveLength(1);
    expect(github.comments.size).toBe(1);
    const [commentId, body] = [...github.comments][0] ?? [];
    expect(review.commentId).toBe(commentId);
    expect(body).toContain(SUMMARY_MARKER);
    expect(body).toContain('The limiter is not keyed per user.');
  });

  it('updates the existing comment when a new commit is pushed', async () => {
    const github = createFakeGithub();
    runWorker(github.client, createFakeLlm());

    await deliverWebhook(app, pullRequestEvent());
    const first = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    github.snapshot.headSha = 'ffff0000';
    await deliverWebhook(app, pushedEvent('ffff0000'));
    const second = await waitForReview({ headSha: 'ffff0000' }, 'completed');

    expect(github.comments.size).toBe(1);
    expect(github.client.createComment).toHaveBeenCalledOnce();
    expect(github.client.updateComment).toHaveBeenCalledOnce();
    expect(second.commentId).toBe(first.commentId);
    expect([...github.comments.values()][0]).toContain('`ffff000`');
  });

  it('never sends a detected secret to the model', async () => {
    const awsKey = `AKIA${'Q'.repeat(16)}`;
    const github = createFakeGithub({
      files: [
        { filename: 'src/config.ts', patch: `@@ -1 +1 @@\n+const key = '${awsKey}';` },
        REVIEWABLE_FILE,
      ],
    });
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    const prompt = llm.complete.mock.calls[0]?.[0];
    expect(prompt?.user).not.toContain(awsKey);
    expect(prompt?.user).toContain('[REDACTED:AWS access key]');
    expect(review.redactedSecrets).toEqual([
      { kind: 'AWS access key', file: 'src/config.ts', line: 1 },
    ]);
    expect([...github.comments.values()][0]).toContain('AWS access key in `src/config.ts:1`');
    expect([...github.comments.values()][0]).not.toContain(awsKey);
  });

  it('skips a change that only touches lockfiles without calling the model', async () => {
    const github = createFakeGithub({
      files: [{ filename: 'package-lock.json', patch: '@@ -1 +1 @@\n+{}' }],
    });
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'skipped');

    expect(review.skipReason).toBe('No reviewable files in this change');
    expect(llm.complete).not.toHaveBeenCalled();
    expect(github.comments.size).toBe(0);
  });

  it('skips a review whose commit was superseded before the worker got to it', async () => {
    const github = createFakeGithub({ headSha: 'newer-commit' });
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'skipped');

    expect(review.skipReason).toBe('Superseded by a newer commit');
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('skips a pull request that was closed before the worker got to it', async () => {
    const github = createFakeGithub({ state: 'closed' });
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'skipped');

    expect(review.skipReason).toBe('Pull request is closed');
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('does nothing when a finished review is processed again', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    const service = createReviewService({ github: github.client, llm });
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    const outcome = await service.processReview(String(review._id), logger);

    expect(outcome).toBe('completed');
    expect(llm.complete).toHaveBeenCalledOnce();
    expect(github.client.createComment).toHaveBeenCalledOnce();
    expect(github.client.updateComment).not.toHaveBeenCalled();
  });

  it('retries a failed model call and then completes', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValueOnce(new Error('LLM request failed (503): overloaded'));
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    expect(review.attempts).toBe(2);
    expect(review.error).toBeUndefined();
    expect(llm.complete).toHaveBeenCalledTimes(2);
    expect(github.comments.size).toBe(1);
  });

  it('marks the review failed once every attempt has been used', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValue(new Error('LLM request failed (503): overloaded'));
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'failed');

    expect(review.attempts).toBe(3);
    expect(review.error).toContain('overloaded');
    expect(llm.complete).toHaveBeenCalledTimes(3);
    expect(github.comments.size).toBe(0);
  });

  it('fails immediately when retrying cannot help', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValue(new PermanentReviewError('LLM request rejected (401): bad key'));
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'failed');

    expect(review.attempts).toBe(1);
    expect(review.error).toContain('bad key');
    expect(llm.complete).toHaveBeenCalledOnce();
  });

  it('remembers which stage a failed review stopped at, and since when', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValue(new PermanentReviewError('LLM request rejected (401): bad key'));
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'failed');

    expect(review.stage).toBe('analyzing');
    expect(review.stageAt).toBeInstanceOf(Date);
  });

  it('does not pay for the model again when only posting the comment failed', async () => {
    const github = createFakeGithub();
    github.client.createComment.mockRejectedValueOnce(new Error('GitHub is down'));
    const llm = createFakeLlm();
    runWorker(github.client, llm);

    await deliverWebhook(app, pullRequestEvent());
    const review = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    expect(review.attempts).toBe(2);
    expect(llm.complete).toHaveBeenCalledOnce();
    expect(github.comments.size).toBe(1);
  });
});
