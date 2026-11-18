// A review fails for real inside BullMQ, then the dashboard's retry endpoint
// brings it back. This is the path where re-adding a job with an existing ID
// would silently do nothing.
import type { Worker } from 'bullmq';
import request from 'supertest';
import { afterEach, describe, expect, it } from 'vitest';
import { PermanentReviewError } from '../../src/errors/review-errors.js';
import { startReviewWorker } from '../../src/queue/review.worker.js';
import { createReviewService } from '../../src/services/review.service.js';
import { createTestApp, sessionCookie } from '../helpers/api.js';
import {
  createFakeGithub,
  createFakeLlm,
  DEFAULT_SHA,
  REVIEW_JSON,
  waitForJobState,
  waitForReview,
} from '../helpers/fakes.js';
import { deliverWebhook, pullRequestEvent } from '../helpers/github-webhook.js';

const app = createTestApp();
let worker: Worker | undefined;

afterEach(async () => {
  await worker?.close();
  worker = undefined;
});

describe('retrying a failed review', () => {
  it('runs the review again and posts the comment', async () => {
    const github = createFakeGithub();
    const llm = createFakeLlm();
    llm.complete.mockRejectedValue(new PermanentReviewError('LLM request rejected (401): bad key'));
    worker = startReviewWorker(createReviewService({ github: github.client, llm }));

    await deliverWebhook(app, pullRequestEvent());
    const failed = await waitForReview({ headSha: DEFAULT_SHA }, 'failed');
    await waitForJobState(String(failed._id), 'failed');

    // The key gets fixed, then someone presses Retry.
    llm.complete.mockResolvedValue({
      text: REVIEW_JSON,
      model: 'fake-model',
      inputTokens: 10,
      outputTokens: 5,
    });
    const response = await request(app)
      .post(`/reviews/${String(failed._id)}/retry`)
      .set('Cookie', await sessionCookie());
    const completed = await waitForReview({ headSha: DEFAULT_SHA }, 'completed');

    expect(response.status).toBe(202);
    expect(completed.attempts).toBe(1);
    expect(completed.error).toBeUndefined();
    expect(github.comments.size).toBe(1);
  });
});
