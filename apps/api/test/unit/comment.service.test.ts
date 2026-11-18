import { describe, expect, it, vi } from 'vitest';
import type { GithubClient, PullRequestRef } from '../../src/integrations/github.js';
import type { Analysis } from '../../src/models/review.model.js';
import {
  formatReviewComment,
  SUMMARY_MARKER,
  upsertSummaryComment,
} from '../../src/services/comment.service.js';

function analysis(overrides: Partial<Analysis> = {}): Analysis {
  return {
    result: {
      summary: 'Adds rate limiting to the login route.',
      risk: 'medium',
      score: 72,
      issues: [
        {
          file: 'src/auth.ts',
          line: 42,
          severity: 'low',
          category: 'style',
          comment: 'Prefer a named constant for the limit.',
          suggestion: null,
        },
        {
          file: 'src/login.ts',
          line: 7,
          severity: 'high',
          category: 'security',
          comment: 'Limiter keys on a spoofable header.',
          suggestion: 'Key on req.ip instead.',
        },
      ],
    },
    model: 'test-model',
    inputTokens: 100,
    outputTokens: 50,
    filesReviewed: 3,
    skippedFiles: [],
    diffTruncated: false,
    redactedSecrets: [],
    ...overrides,
  };
}

describe('formatReviewComment', () => {
  const comment = formatReviewComment(analysis(), 'a1b2c3d4e5f6');

  it('starts with the hidden marker used to find the comment again', () => {
    expect(comment.startsWith(`${SUMMARY_MARKER}\n`)).toBe(true);
  });

  it('shows risk, score and issue count', () => {
    expect(comment).toContain('**Risk: medium** | **Score: 72/100** | **Issues: 2**');
  });

  it('lists the most severe issues first', () => {
    expect(comment.indexOf('src/login.ts:7')).toBeLessThan(comment.indexOf('src/auth.ts:42'));
  });

  it('includes the suggestion when there is one and omits it otherwise', () => {
    expect(comment).toContain('*Suggestion:* Key on req.ip instead.');
    expect(comment.match(/\*Suggestion:\*/g)).toHaveLength(1);
  });

  it('identifies the reviewed commit and model', () => {
    expect(comment).toContain('Reviewed commit `a1b2c3d` with `test-model`. 3 file(s) reviewed.');
  });

  it('omits the issues section and notes when there is nothing to report', () => {
    const clean = formatReviewComment(
      analysis({ result: { summary: 'Looks good.', risk: 'low', score: 99, issues: [] } }),
      'abc1234',
    );

    expect(clean).not.toContain('### Issues');
    expect(clean).not.toContain('**Notes**');
  });

  it('lists skipped files, capped at ten with a count of the rest', () => {
    const skippedFiles = Array.from({ length: 12 }, (_, i) => ({
      filename: `gen/file${i}.ts`,
      reason: 'generated' as const,
    }));

    const text = formatReviewComment(analysis({ skippedFiles }), 'abc1234');

    expect(text).toContain('Skipped 12 file(s)');
    expect(text).toContain('`gen/file9.ts`, and 2 more');
    expect(text).not.toContain('gen/file10.ts');
  });

  it('warns about redacted secrets by location and kind only', () => {
    const text = formatReviewComment(
      analysis({ redactedSecrets: [{ kind: 'AWS access key', file: 'src/config.ts', line: 12 }] }),
      'abc1234',
    );

    expect(text).toContain('AWS access key in `src/config.ts:12`');
    expect(text).toContain('rotate');
  });

  it('says so when the diff was truncated', () => {
    const text = formatReviewComment(analysis({ diffTruncated: true }), 'abc1234');

    expect(text).toContain('truncated');
  });

  it('does not ping users mentioned in model output', () => {
    const base = analysis();
    const text = formatReviewComment(
      analysis({
        result: { ...base.result, summary: 'cc @octocat for a look', issues: [] },
      }),
      'abc1234',
    );

    expect(text).not.toContain('@octocat');
    expect(text).toContain('@​octocat');
  });

  it('stays under the GitHub limit and says how many issues were dropped', () => {
    const issue = {
      file: 'src/a.ts',
      line: 1,
      severity: 'low' as const,
      category: 'other' as const,
      comment: 'x'.repeat(4000),
      suggestion: null,
    };
    const base = analysis();

    const text = formatReviewComment(
      analysis({ result: { ...base.result, issues: Array.from({ length: 25 }, () => issue) } }),
      'abc1234',
    );

    expect(text.length).toBeLessThan(65_536);
    expect(text).toMatch(/\d+ more issue\(s\) were omitted/);
  });
});

describe('upsertSummaryComment', () => {
  const ref: PullRequestRef = { installationId: 1, repoFullName: 'acme/shop', prNumber: 42 };

  function fakeGithub(overrides: Partial<GithubClient> = {}) {
    return {
      getPullRequest: vi.fn(),
      findSummaryComment: vi.fn().mockResolvedValue(null),
      createComment: vi.fn().mockResolvedValue(900),
      updateComment: vi.fn().mockResolvedValue(true),
      ...overrides,
    } satisfies GithubClient;
  }

  it('updates the stored comment without listing comments', async () => {
    const github = fakeGithub();

    const id = await upsertSummaryComment(github, ref, 'body', 555);

    expect(id).toBe(555);
    expect(github.updateComment).toHaveBeenCalledWith(ref, 555, 'body');
    expect(github.findSummaryComment).not.toHaveBeenCalled();
    expect(github.createComment).not.toHaveBeenCalled();
  });

  it('finds the comment by its marker when no ID is stored', async () => {
    const github = fakeGithub({ findSummaryComment: vi.fn().mockResolvedValue(777) });

    const id = await upsertSummaryComment(github, ref, 'body', null);

    expect(id).toBe(777);
    expect(github.findSummaryComment).toHaveBeenCalledWith(ref, SUMMARY_MARKER);
    expect(github.createComment).not.toHaveBeenCalled();
  });

  it('creates the comment when none exists', async () => {
    const github = fakeGithub();

    const id = await upsertSummaryComment(github, ref, 'body', null);

    expect(id).toBe(900);
    expect(github.createComment).toHaveBeenCalledWith(ref, 'body');
  });

  it('creates a new comment when the stored one was deleted', async () => {
    const github = fakeGithub({ updateComment: vi.fn().mockResolvedValue(false) });

    const id = await upsertSummaryComment(github, ref, 'body', 555);

    expect(id).toBe(900);
    expect(github.createComment).toHaveBeenCalledOnce();
  });
});
