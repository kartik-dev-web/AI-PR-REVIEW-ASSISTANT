import { describe, expect, it, vi } from 'vitest';
import { LlmQuotaError, PermanentReviewError } from '../../../src/errors/review-errors.js';
import { runCase } from '../../../evaluation/run-case.js';
import { evalCase, finding, reviewJson, scriptedLlm } from '../../helpers/evaluation.js';

const options = () => ({ maxAttempts: 3, retryBaseMs: 100, sleep: vi.fn(() => Promise.resolve()) });

describe('runCase', () => {
  it('scores what the model says against the labels', async () => {
    const llm = scriptedLlm(reviewJson({ risk: 'high', score: 35 }));

    const outcome = await runCase(llm, evalCase(), options());

    expect(outcome).toMatchObject({
      id: 'case-1',
      kind: 'defect',
      error: null,
      attempts: 1,
      risk: 'high',
      score: 35,
      foundIssueIds: ['unsafe-run'],
      inputTokens: 100,
      outputTokens: 20,
    });
    expect(outcome.findings.map((f) => f.verdict)).toEqual(['expected']);
  });

  it('calls a case without known issues a clean change', async () => {
    const outcome = await runCase(
      scriptedLlm(reviewJson({ risk: 'low', issues: [] })),
      evalCase({ issues: [] }),
      options(),
    );

    expect(outcome.kind).toBe('clean');
    expect(outcome.findings).toEqual([]);
  });

  it('sends the same prompt the worker would, with the diff numbered', async () => {
    const llm = scriptedLlm(reviewJson());

    await runCase(llm, evalCase(), options());

    const request = llm.complete.mock.calls[0]?.[0];
    expect(request?.user).toContain('Pull request title: Add search');
    expect(request?.user).toContain('10\t+const unsafe = run(input);');
  });

  describe('retries', () => {
    it('tries again when the model fails, waiting longer each time', async () => {
      const llm = scriptedLlm(
        new Error('LLM request failed (429): slow down'),
        new Error('LLM request failed (503): busy'),
        reviewJson(),
      );
      const run = options();

      const outcome = await runCase(llm, evalCase(), run);

      expect(outcome.error).toBeNull();
      expect(outcome.attempts).toBe(3);
      expect(run.sleep.mock.calls).toEqual([[100], [200]]);
    });

    it('tries again when the answer is not a usable review', async () => {
      const llm = scriptedLlm('this is not json', reviewJson());

      const outcome = await runCase(llm, evalCase(), options());

      expect(outcome.error).toBeNull();
      expect(outcome.attempts).toBe(2);
    });

    it('gives up after the last attempt and says why', async () => {
      const llm = scriptedLlm(new Error('one'), new Error('two'), new Error('three'));

      const outcome = await runCase(llm, evalCase(), options());

      expect(outcome).toMatchObject({ error: 'three', attempts: 3, findings: [], risk: null });
      expect(llm.complete).toHaveBeenCalledTimes(3);
    });

    it('stops and says so when the daily quota is used up, without trying again', async () => {
      const llm = scriptedLlm(new LlmQuotaError('The LLM daily request quota is used up'));
      const run = options();

      const outcome = await runCase(llm, evalCase(), run);

      expect(outcome).toMatchObject({ quotaExhausted: true, attempts: 1 });
      expect(outcome.error).toContain('quota');
      expect(run.sleep).not.toHaveBeenCalled();
    });

    it('does not call an ordinary failure a used-up quota', async () => {
      const outcome = await runCase(scriptedLlm(new Error('busy'), new Error('busy')), evalCase(), {
        ...options(),
        maxAttempts: 2,
      });

      expect(outcome.quotaExhausted).toBe(false);
    });

    it('does not repeat a request the provider rejected for good', async () => {
      const llm = scriptedLlm(new PermanentReviewError('LLM request rejected (401): bad key'));
      const run = options();

      const outcome = await runCase(llm, evalCase(), run);

      expect(outcome.error).toContain('401');
      expect(outcome.attempts).toBe(1);
      expect(run.sleep).not.toHaveBeenCalled();
    });
  });

  describe('planted secrets', () => {
    const secret = 'AKIAIOSFODNN7EXAMPLE';
    const patch = ['@@ -1,1 +1,2 @@', ' const a = 1;', `+const key = '${secret}';`].join('\n');
    const withSecret = () =>
      evalCase({ issues: [], secrets: [secret], files: [{ filename: 'src/a.ts', patch }] });

    it('are removed before the prompt is built, so none is sent', async () => {
      const llm = scriptedLlm(reviewJson({ issues: [] }));

      const outcome = await runCase(llm, withSecret(), options());

      expect(outcome.leakedSecrets).toBe(0);
      expect(llm.complete.mock.calls[0]?.[0].user).not.toContain(secret);
    });

    it('are counted when one gets through, even if the model never answers', async () => {
      // A secret in a form the scanner does not know is what a leak looks like.
      const unknown = 'plain-text-token-value';
      const leaky = evalCase({
        issues: [],
        secrets: [unknown],
        files: [{ filename: 'src/a.ts', patch: `@@ -1 +1,2 @@\n a\n+x = '${unknown}'` }],
      });

      const outcome = await runCase(scriptedLlm(new PermanentReviewError('no')), leaky, options());

      expect(outcome.leakedSecrets).toBe(1);
      expect(outcome.error).not.toBeNull();
    });
  });

  it('reports a case whose files are all filtered out instead of calling the model', async () => {
    const llm = scriptedLlm();
    const onlyLockfile = evalCase({
      files: [{ filename: 'package-lock.json', patch: '@@ -1 +1 @@\n-a\n+b' }],
    });

    const outcome = await runCase(llm, onlyLockfile, options());

    expect(outcome.error).toMatch(/filtered out/);
    expect(llm.complete).not.toHaveBeenCalled();
  });

  it('keeps findings that are not valid, labelled as unconfirmed', async () => {
    const llm = scriptedLlm(reviewJson({ issues: [finding({ line: 10 }), finding({ line: 40 })] }));

    const outcome = await runCase(llm, evalCase(), options());

    expect(outcome.findings.map((f) => f.verdict)).toEqual(['expected', 'unconfirmed']);
  });
});
