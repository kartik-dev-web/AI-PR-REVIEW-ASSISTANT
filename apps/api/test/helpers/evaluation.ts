// Builders for the evaluation tests: cases, findings and a scripted model.
import { vi } from 'vitest';
import type { LlmClient } from '../../src/integrations/llm/types.js';
import type { ReviewIssue, ReviewResult } from '../../src/schemas/review-result.schema.js';
import type { EvalCase } from '../../evaluation/types.js';

// Lines 10 and 11 of src/a.ts are added lines.
export const PATCH = [
  '@@ -8,3 +8,5 @@',
  ' const a = 1;',
  ' const b = 2;',
  '+const unsafe = run(input);',
  '+use(unsafe);',
  ' export { a };',
].join('\n');

export function evalCase(overrides: Partial<EvalCase> = {}): EvalCase {
  return {
    id: 'case-1',
    title: 'Add search',
    summary: 'A case for tests.',
    issues: [{ id: 'unsafe-run', file: 'src/a.ts', lines: [10, 11], note: 'Unsafe call.' }],
    acceptable: [],
    acceptedCategories: [],
    secrets: [],
    files: [{ filename: 'src/a.ts', patch: PATCH }],
    ...overrides,
  };
}

export function finding(overrides: Partial<ReviewIssue> = {}): ReviewIssue {
  return {
    file: 'src/a.ts',
    line: 10,
    severity: 'high',
    category: 'security',
    comment: 'Runs unchecked input.',
    suggestion: null,
    ...overrides,
  };
}

export function reviewJson(overrides: Partial<ReviewResult> = {}): string {
  return JSON.stringify({
    summary: 'A summary.',
    risk: 'high',
    score: 40,
    issues: [finding()],
    ...overrides,
  });
}

export function scriptedLlm(...replies: (string | Error)[]) {
  const complete = vi.fn<LlmClient['complete']>();
  for (const reply of replies) {
    if (reply instanceof Error) complete.mockRejectedValueOnce(reply);
    else {
      complete.mockResolvedValueOnce({
        text: reply,
        model: 'test-model',
        inputTokens: 100,
        outputTokens: 20,
      });
    }
  }
  return { complete } satisfies LlmClient;
}
