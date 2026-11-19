import { describe, expect, it, vi } from 'vitest';
import { runEvaluation } from '../../../evaluation/run-evaluation.js';
import { LlmQuotaError } from '../../../src/errors/review-errors.js';
import type { CaseOutcome, Report } from '../../../evaluation/types.js';
import { evalCase, reviewJson, scriptedLlm } from '../../helpers/evaluation.js';

const options = (overrides = {}) => ({
  model: 'test-model',
  delayMs: 5_000,
  maxAttempts: 1,
  retryBaseMs: 1,
  sleep: vi.fn(() => Promise.resolve()),
  ...overrides,
});

const cases = () => [evalCase({ id: 'one' }), evalCase({ id: 'two' }), evalCase({ id: 'three' })];

describe('runEvaluation', () => {
  it('runs every case and summarises them', async () => {
    const llm = scriptedLlm(reviewJson(), reviewJson(), reviewJson());

    const report = await runEvaluation(llm, cases(), options());

    expect(report.model).toBe('test-model');
    expect(report.cases.map((outcome) => outcome.id)).toEqual(['one', 'two', 'three']);
    expect(report.summary.casesScored).toBe(3);
    expect(report.summary.knownIssues).toEqual({ total: 3, found: 3 });
  });

  it('pauses between cases to stay under the rate limit, but not before the first', async () => {
    const run = options();

    await runEvaluation(scriptedLlm(reviewJson(), reviewJson(), reviewJson()), cases(), run);

    expect(run.sleep.mock.calls).toEqual([[5_000], [5_000]]);
  });

  it('reports each case as soon as it finishes', async () => {
    const onOutcome = vi.fn<(outcome: CaseOutcome, index: number, total: number) => void>();

    await runEvaluation(
      scriptedLlm(reviewJson(), reviewJson(), reviewJson()),
      cases(),
      options({ onOutcome }),
    );

    expect(
      onOutcome.mock.calls.map(([outcome, index, total]) => [outcome.id, index, total]),
    ).toEqual([
      ['one', 0, 3],
      ['two', 1, 3],
      ['three', 2, 3],
    ]);
  });

  it('carries on after a case fails and keeps it in the report', async () => {
    const llm = scriptedLlm(reviewJson(), new Error('down'), reviewJson());

    const report = await runEvaluation(llm, cases(), options());

    expect(report.cases.map((outcome) => outcome.error)).toEqual([null, 'down', null]);
    expect(report.summary).toMatchObject({ casesTotal: 3, casesScored: 2 });
  });

  describe('when the daily quota runs out', () => {
    const quota = () => new LlmQuotaError('The LLM daily request quota is used up');

    it('stops, keeps what was scored, and lists the cases it never reached', async () => {
      const llm = scriptedLlm(reviewJson(), quota());

      const report = await runEvaluation(llm, cases(), options());

      expect(report.cases.map((outcome) => outcome.id)).toEqual(['one', 'two']);
      expect(report.notRun).toEqual(['three']);
      expect(report.summary).toMatchObject({ casesTotal: 3, casesScored: 1 });
      expect(llm.complete).toHaveBeenCalledTimes(2);
    });

    it('does not wait before giving up, since the next case would fail the same way', async () => {
      const run = options();

      await runEvaluation(scriptedLlm(quota()), cases(), run);

      expect(run.sleep).not.toHaveBeenCalled();
    });

    it('has nothing left over when the last case is the one that hit the limit', async () => {
      const report = await runEvaluation(
        scriptedLlm(reviewJson(), reviewJson(), quota()),
        cases(),
        options(),
      );

      expect(report.notRun).toEqual([]);
    });
  });

  describe('snapshots', () => {
    it('hands over the report after every case, with the cases still to come listed as not run', async () => {
      const snapshots: { done: string[]; notRun: string[] }[] = [];

      await runEvaluation(scriptedLlm(reviewJson(), reviewJson(), reviewJson()), cases(), {
        ...options(),
        onSnapshot: (report) => {
          snapshots.push({ done: report.cases.map((c) => c.id), notRun: report.notRun });
        },
      });

      expect(snapshots).toEqual([
        { done: ['one'], notRun: ['two', 'three'] },
        { done: ['one', 'two'], notRun: ['three'] },
        { done: ['one', 'two', 'three'], notRun: [] },
      ]);
    });

    it('hands over the report when the quota stops the run, and it is the one returned', async () => {
      const snapshots: Report[] = [];

      const report = await runEvaluation(
        scriptedLlm(reviewJson(), new LlmQuotaError('The LLM daily request quota is used up')),
        cases(),
        {
          ...options(),
          onSnapshot: (snapshot) => snapshots.push(snapshot),
        },
      );

      expect(snapshots.at(-1)).toBe(report);
      expect(report.notRun).toEqual(['three']);
    });
  });

  it('records when it started', async () => {
    const report = await runEvaluation(scriptedLlm(reviewJson()), [evalCase()], options());

    expect(new Date(report.startedAt).getTime()).toBeLessThanOrEqual(Date.now());
    expect(report.durationMs).toBeGreaterThanOrEqual(0);
  });
});
