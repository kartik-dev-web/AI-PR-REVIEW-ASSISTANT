// Decides what to do with a verified GitHub webhook: ignore it, record a PR
// state change, or create a review and queue it for the worker.
import { parseOrThrow } from '../lib/validation.js';
import { enqueueReview } from '../queue/review.queue.js';
import { findOrCreateReview, setPrState } from '../repositories/review.repository.js';
import { claimDelivery, releaseDelivery } from '../repositories/webhook-delivery.repository.js';
import { type PullRequestEvent, pullRequestEventSchema } from '../schemas/github-webhook.schema.js';
import { announceReview } from './review-events.service.js';

export type WebhookOutcome = 'queued' | 'duplicate' | 'ignored' | 'pr_closed';

export interface GithubWebhook {
  deliveryId: string;
  event: string;
  payload: unknown;
}

// `ready_for_review` is included because drafts are skipped: without it, a
// draft that is marked ready would not be reviewed until its next push.
const REVIEWABLE_ACTIONS = new Set(['opened', 'synchronize', 'reopened', 'ready_for_review']);

export async function handleGithubWebhook(webhook: GithubWebhook): Promise<WebhookOutcome> {
  if (webhook.event !== 'pull_request') return 'ignored';

  const event = parseOrThrow(pullRequestEventSchema, webhook.payload, 'pull_request payload');

  if (!(await claimDelivery(webhook.deliveryId, webhook.event))) return 'duplicate';

  try {
    return await handlePullRequestEvent(event);
  } catch (err) {
    // Give the claim back so that redelivering the event from GitHub can
    // succeed once the underlying problem (e.g. Redis down) is fixed.
    await releaseDelivery(webhook.deliveryId);
    throw err;
  }
}

async function handlePullRequestEvent(event: PullRequestEvent): Promise<WebhookOutcome> {
  const { action, number: prNumber, pull_request: pr, repository } = event;

  if (action === 'closed') {
    await setPrState(repository.id, prNumber, 'closed');
    return 'pr_closed';
  }

  if (!REVIEWABLE_ACTIONS.has(action) || pr.draft) return 'ignored';

  if (action === 'reopened') {
    await setPrState(repository.id, prNumber, 'open');
  }

  const review = await findOrCreateReview({
    installationId: event.installation.id,
    repoId: repository.id,
    repoFullName: repository.full_name,
    prNumber,
    prTitle: pr.title,
    prAuthor: pr.user.login,
    prUrl: pr.html_url,
    headSha: pr.head.sha,
  });

  // A review that already left the `queued` state has been picked up for this
  // commit before (e.g. the PR was closed and reopened without new commits).
  if (review.status !== 'queued') return 'duplicate';

  await enqueueReview(review.id);
  await announceReview(review.id);
  return 'queued';
}
