// Builds the review summaries that live events carry.
import type { ReviewListItem } from '../../src/schemas/review-event.schema.js';

let counter = 0;

export function reviewItem(overrides: Partial<ReviewListItem> = {}): ReviewListItem {
  counter += 1;
  return {
    id: `65f1a2b3c4d5e6f7081${String(counter).padStart(5, '0')}`,
    repoId: 1001,
    repoFullName: 'acme/shop',
    prNumber: counter,
    prTitle: `Pull request ${counter}`,
    prAuthor: 'octocat',
    prUrl: `https://github.com/acme/shop/pull/${counter}`,
    prState: 'open',
    headSha: `sha-${counter}`,
    status: 'completed',
    attempts: 1,
    stage: null,
    stageAt: null,
    error: null,
    skipReason: null,
    risk: 'low',
    score: 80,
    issueCount: 0,
    createdAt: new Date('2026-01-01T10:00:00Z'),
    completedAt: new Date('2026-01-01T10:01:00Z'),
    ...overrides,
  };
}
