// Inserts review documents directly, for tests of the read side.
import { ReviewModel } from '../../src/models/review.model.js';

let counter = 0;

type ReviewOverrides = Partial<{
  repoId: number;
  repoFullName: string;
  prNumber: number;
  prTitle: string;
  prAuthor: string;
  prState: 'open' | 'closed';
  headSha: string;
  status: 'queued' | 'processing' | 'completed' | 'failed' | 'skipped';
  attempts: number;
  stage: 'fetching' | 'redacting' | 'analyzing' | 'posting';
  stageAt: Date;
  error: string;
  createdAt: Date;
  result: {
    summary: string;
    risk: 'low' | 'medium' | 'high';
    score: number;
    issues: {
      file: string;
      line: number;
      severity: 'low' | 'medium' | 'high';
      category:
        'bug' | 'security' | 'performance' | 'maintainability' | 'testing' | 'style' | 'other';
      comment: string;
      suggestion?: string;
    }[];
  };
}>;

export function issues(count: number) {
  return Array.from({ length: count }, (_, i) => ({
    file: 'src/app.ts',
    line: i + 1,
    severity: 'medium' as const,
    category: 'bug' as const,
    comment: `Issue ${i + 1}`,
  }));
}

export function seedReview(overrides: ReviewOverrides = {}) {
  counter += 1;
  const status = overrides.status ?? 'completed';
  return ReviewModel.create({
    installationId: 7,
    repoId: 1001,
    repoFullName: 'acme/shop',
    prNumber: counter,
    prTitle: `Pull request ${counter}`,
    prAuthor: 'octocat',
    prUrl: `https://github.com/acme/shop/pull/${counter}`,
    prState: 'open',
    headSha: `sha-${counter}`,
    status,
    attempts: 1,
    ...(status === 'completed' && {
      result: { summary: 'Looks fine.', risk: 'low', score: 80, issues: [] },
    }),
    ...overrides,
  });
}
