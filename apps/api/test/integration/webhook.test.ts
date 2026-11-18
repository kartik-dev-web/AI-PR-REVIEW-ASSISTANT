import { describe, expect, it, vi } from 'vitest';
import { createTestApp } from '../helpers/api.js';
import { ReviewModel } from '../../src/models/review.model.js';
import { reviewQueue } from '../../src/queue/review.queue.js';
import { deliverWebhook, pullRequestEvent } from '../helpers/github-webhook.js';

const app = createTestApp();

async function queuedReviewIds(): Promise<string[]> {
  const jobs = await reviewQueue.getJobs(['waiting']);
  return jobs.map((job) => job.data.reviewId);
}

describe('POST /webhooks/github', () => {
  it('saves a queued review and enqueues a job for an opened pull request', async () => {
    const response = await deliverWebhook(app, pullRequestEvent());

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'queued' });

    const reviews = await ReviewModel.find().lean();
    expect(reviews).toHaveLength(1);
    expect(reviews[0]).toMatchObject({
      installationId: 7,
      repoId: 1001,
      repoFullName: 'acme/shop',
      prNumber: 42,
      prTitle: 'Add login rate limiting',
      prAuthor: 'octocat',
      headSha: 'a1b2c3d4e5f6',
      prState: 'open',
      status: 'queued',
    });
    expect(await queuedReviewIds()).toEqual([String(reviews[0]?._id)]);
  });

  it('rejects a request whose signature does not match the body', async () => {
    const response = await deliverWebhook(app, pullRequestEvent(), {
      signature: `sha256=${'0'.repeat(64)}`,
    });

    expect(response.status).toBe(401);
    expect(response.body).toMatchObject({ error: { code: 'UNAUTHORIZED' } });
    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('rejects a request without GitHub headers', async () => {
    const response = await deliverWebhook(app, pullRequestEvent(), { event: '' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({ error: { code: 'VALIDATION_ERROR' } });
  });

  it('rejects a signed payload that is missing required fields', async () => {
    const response = await deliverWebhook(app, { action: 'opened' });

    expect(response.status).toBe(400);
    expect(response.body).toMatchObject({
      error: { code: 'VALIDATION_ERROR', message: 'Invalid pull_request payload' },
    });
  });

  it('handles a redelivered event only once', async () => {
    const deliveryId = 'delivery-1';

    await deliverWebhook(app, pullRequestEvent(), { deliveryId });
    const second = await deliverWebhook(app, pullRequestEvent(), { deliveryId });

    expect(second.body).toEqual({ status: 'duplicate' });
    expect(await ReviewModel.countDocuments()).toBe(1);
    expect(await queuedReviewIds()).toHaveLength(1);
  });

  it('accepts a redelivery after the first attempt failed to enqueue', async () => {
    const deliveryId = 'delivery-2';
    vi.spyOn(reviewQueue, 'add').mockRejectedValueOnce(new Error('Redis unavailable'));

    const failed = await deliverWebhook(app, pullRequestEvent(), { deliveryId });
    const retried = await deliverWebhook(app, pullRequestEvent(), { deliveryId });

    expect(failed.status).toBe(500);
    expect(retried.body).toEqual({ status: 'queued' });
    expect(await ReviewModel.countDocuments()).toBe(1);
    expect(await queuedReviewIds()).toHaveLength(1);
  });

  it('creates one review when two different events arrive for the same commit', async () => {
    await deliverWebhook(app, pullRequestEvent({ action: 'opened' }));
    await deliverWebhook(app, pullRequestEvent({ action: 'synchronize' }));

    expect(await ReviewModel.countDocuments()).toBe(1);
    expect(await queuedReviewIds()).toHaveLength(1);
  });

  it('creates a new review when a new commit is pushed', async () => {
    const event = pullRequestEvent();
    const pushed = pullRequestEvent({
      action: 'synchronize',
      pull_request: { ...event.pull_request, head: { sha: 'ffff0000' } },
    });

    await deliverWebhook(app, event);
    await deliverWebhook(app, pushed);

    expect(await ReviewModel.countDocuments()).toBe(2);
    expect(await queuedReviewIds()).toHaveLength(2);
  });

  it('ignores draft pull requests', async () => {
    const event = pullRequestEvent();
    const draft = pullRequestEvent({ pull_request: { ...event.pull_request, draft: true } });

    const response = await deliverWebhook(app, draft);

    expect(response.body).toEqual({ status: 'ignored' });
    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('ignores pull request actions that do not change the code', async () => {
    const response = await deliverWebhook(app, pullRequestEvent({ action: 'labeled' }));

    expect(response.body).toEqual({ status: 'ignored' });
    expect(await ReviewModel.countDocuments()).toBe(0);
  });

  it('ignores events other than pull_request', async () => {
    const response = await deliverWebhook(app, { zen: 'Keep it simple.' }, { event: 'ping' });

    expect(response.status).toBe(200);
    expect(response.body).toEqual({ status: 'ignored' });
  });

  it('marks existing reviews closed when the pull request is closed', async () => {
    await deliverWebhook(app, pullRequestEvent());

    const response = await deliverWebhook(app, pullRequestEvent({ action: 'closed' }));

    expect(response.body).toEqual({ status: 'pr_closed' });
    expect(await ReviewModel.findOne().lean()).toMatchObject({ prState: 'closed' });
  });

  it('marks reviews open again when the pull request is reopened', async () => {
    await deliverWebhook(app, pullRequestEvent());
    await deliverWebhook(app, pullRequestEvent({ action: 'closed' }));

    await deliverWebhook(app, pullRequestEvent({ action: 'reopened' }));

    expect(await ReviewModel.findOne().lean()).toMatchObject({ prState: 'open' });
  });
});
