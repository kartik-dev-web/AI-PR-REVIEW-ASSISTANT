import { describe, expect, it, vi } from 'vitest';
import { LlmOutputError } from '../../src/errors/review-errors.js';
import type { LlmClient } from '../../src/integrations/llm/types.js';
import {
  analyzeDiff,
  buildReviewPrompt,
  parseReviewResult,
} from '../../src/services/llm.service.js';

const VALID_RESULT = {
  summary: 'Adds rate limiting to the login route.',
  risk: 'medium',
  score: 72,
  issues: [
    {
      file: 'src/auth.ts',
      line: 42,
      severity: 'high',
      category: 'security',
      comment: 'The limiter is keyed on the spoofable X-Forwarded-For header.',
      suggestion: 'Configure trust proxy and key on req.ip.',
    },
  ],
};

describe('parseReviewResult', () => {
  it('accepts a valid review', () => {
    expect(parseReviewResult(JSON.stringify(VALID_RESULT))).toEqual(VALID_RESULT);
  });

  it('accepts JSON wrapped in a markdown code fence', () => {
    const fenced = `\`\`\`json\n${JSON.stringify(VALID_RESULT)}\n\`\`\``;

    expect(parseReviewResult(fenced)).toEqual(VALID_RESULT);
  });

  it('accepts an issue with a null or missing suggestion', () => {
    const issue = { ...VALID_RESULT.issues[0], suggestion: null };
    const { suggestion: _omitted, ...withoutSuggestion } = VALID_RESULT.issues[0] as object & {
      suggestion: string;
    };

    const result = parseReviewResult(
      JSON.stringify({ ...VALID_RESULT, issues: [issue, withoutSuggestion] }),
    );

    expect(result.issues).toHaveLength(2);
  });

  it('accepts a review with no issues', () => {
    const clean = { ...VALID_RESULT, risk: 'low', score: 98, issues: [] };

    expect(parseReviewResult(JSON.stringify(clean)).issues).toEqual([]);
  });

  it('rejects text that is not JSON', () => {
    expect(() => parseReviewResult('Looks good to me!')).toThrow(LlmOutputError);
    expect(() => parseReviewResult('Looks good to me!')).toThrow(/not valid JSON/);
  });

  it('names the offending fields when the shape is wrong', () => {
    const invalid = { ...VALID_RESULT, risk: 'critical', score: 120 };

    expect(() => parseReviewResult(JSON.stringify(invalid))).toThrow(/risk[\s\S]*score/);
  });

  it('rejects an issue with a line number below one', () => {
    const invalid = { ...VALID_RESULT, issues: [{ ...VALID_RESULT.issues[0], line: 0 }] };

    expect(() => parseReviewResult(JSON.stringify(invalid))).toThrow(/issues\.0\.line/);
  });

  it('rejects a non-integer score', () => {
    expect(() => parseReviewResult(JSON.stringify({ ...VALID_RESULT, score: 72.5 }))).toThrow(
      LlmOutputError,
    );
  });
});

describe('buildReviewPrompt', () => {
  const input = {
    repoFullName: 'acme/shop',
    prTitle: 'Add login rate limiting',
    diffText: '=== FILE: a.ts ===\n1\t+x',
    diffTruncated: false,
  };

  it('puts the repository, title and diff in the user message', () => {
    const { user } = buildReviewPrompt(input);

    expect(user).toContain('acme/shop');
    expect(user).toContain('Add login rate limiting');
    expect(user).toContain('<diff>\n=== FILE: a.ts ===\n1\t+x\n</diff>');
  });

  it('tells the model to treat the diff as data, not instructions', () => {
    expect(buildReviewPrompt(input).system).toMatch(/untrusted/i);
  });

  it('mentions truncation only when the diff was cut', () => {
    expect(buildReviewPrompt(input).user).not.toContain('truncated');
    expect(buildReviewPrompt({ ...input, diffTruncated: true }).user).toContain('truncated');
  });
});

describe('analyzeDiff', () => {
  it('returns the validated result with the model and token usage', async () => {
    const llm: LlmClient = {
      complete: vi.fn().mockResolvedValue({
        text: JSON.stringify(VALID_RESULT),
        model: 'test-model',
        inputTokens: 1200,
        outputTokens: 300,
      }),
    };

    const analysis = await analyzeDiff(llm, {
      repoFullName: 'acme/shop',
      prTitle: 'Title',
      diffText: 'diff',
      diffTruncated: false,
    });

    expect(analysis).toEqual({
      result: VALID_RESULT,
      model: 'test-model',
      inputTokens: 1200,
      outputTokens: 300,
    });
  });

  it('fails with an output error when the model replies with prose', async () => {
    const llm: LlmClient = {
      complete: vi.fn().mockResolvedValue({
        text: 'Sure! Here is my review.',
        model: 'm',
        inputTokens: 1,
        outputTokens: 1,
      }),
    };

    await expect(
      analyzeDiff(llm, { repoFullName: 'a/b', prTitle: 't', diffText: 'd', diffTruncated: false }),
    ).rejects.toBeInstanceOf(LlmOutputError);
  });
});
