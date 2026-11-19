import { describe, expect, it, vi } from 'vitest';
import { runEvaluation } from '../../../evaluation/run-evaluation.js';
import type { CaseOutcome } from '../../../evaluation/types.js';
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

  it('records when it started', async () => {
    const report = await runEvaluation(scriptedLlm(reviewJson()), [evalCase()], options());

    expect(new Date(report.startedAt).getTime()).toBeLessThanOrEqual(Date.now());
    expect(report.durationMs).toBeGreaterThanOrEqual(0);
  });
});
