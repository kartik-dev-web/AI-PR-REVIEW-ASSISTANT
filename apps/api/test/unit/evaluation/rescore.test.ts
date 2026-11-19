import { describe, expect, it } from 'vitest';
import { parseReport, rescoreReport } from '../../../evaluation/rescore.js';
import { runEvaluation } from '../../../evaluation/run-evaluation.js';
import { evalCase, finding, reviewJson, scriptedLlm } from '../../helpers/evaluation.js';

const options = {
  model: 'test-model',
  delayMs: 0,
  maxAttempts: 1,
  retryBaseMs: 1,
  sleep: () => Promise.resolve(),
};

// A saved report, as it comes back from a file: plain JSON.
async function savedReport(...replies: string[]) {
  const cases = replies.map((_reply, index) => evalCase({ id: `case-${index + 1}` }));
  const report = await runEvaluation(scriptedLlm(...replies), cases, options);
  return JSON.parse(JSON.stringify(report)) as unknown;
}

describe('parseReport', () => {
  it('reads a report that went through a JSON file', async () => {
    const report = parseReport(await savedReport(reviewJson()));

    expect(report.model).toBe('test-model');
    expect(report.cases).toHaveLength(1);
  });

  it('says what is wrong with a file that is not a report', () => {
    expect(() => parseReport({ hello: 'world' })).toThrow(/not a report written by this script/);
  });
});

describe('rescoreReport', () => {
  it('scores the saved findings again against labels that have changed since', async () => {
    const saved = parseReport(
      await savedReport(reviewJson({ issues: [finding({ line: 10 }), finding({ line: 30 })] })),
    );
    expect(saved.summary.findings).toMatchObject({ expected: 1, unconfirmed: 1 });

    // Someone read the second finding and decided it was a real problem.
    const relabelled = evalCase({
      id: 'case-1',
      acceptable: [{ file: 'src/a.ts', lines: [30, 30], note: 'A real problem.' }],
    });
    const rescored = rescoreReport(saved, [relabelled]);

    expect(rescored.summary.findings).toMatchObject({ expected: 1, acceptable: 1, unconfirmed: 0 });
    expect(rescored.summary.precision).toBe(1);
  });

  it('follows a change in which problems a case has', async () => {
    const saved = parseReport(await savedReport(reviewJson()));

    const clean = rescoreReport(saved, [evalCase({ id: 'case-1', issues: [] })]);

    expect(clean.cases[0]).toMatchObject({ kind: 'clean', knownIssueIds: [], foundIssueIds: [] });
    expect(clean.summary.knownIssues).toEqual({ total: 0, found: 0 });
  });

  it('keeps everything that came from the run itself', async () => {
    const saved = parseReport(await savedReport(reviewJson({ risk: 'medium', score: 61 })));

    const rescored = rescoreReport(saved, [evalCase({ id: 'case-1' })]);

    expect(rescored.cases[0]).toMatchObject({
      risk: 'medium',
      score: 61,
      inputTokens: 100,
      outputTokens: 20,
      attempts: 1,
    });
    expect(rescored.model).toBe(saved.model);
    expect(rescored.startedAt).toBe(saved.startedAt);
  });

  it('keeps the cases a run never reached', async () => {
    const saved = { ...parseReport(await savedReport(reviewJson())), notRun: ['later'] };

    const rescored = rescoreReport(saved, [evalCase({ id: 'case-1' })]);

    expect(rescored.notRun).toEqual(['later']);
    expect(rescored.summary.casesTotal).toBe(2);
  });

  it('refuses a report with a case the dataset no longer has', async () => {
    const saved = parseReport(await savedReport(reviewJson()));

    expect(() => rescoreReport(saved, [evalCase({ id: 'another' })])).toThrow(
      /"case-1", which is no longer in the dataset/,
    );
  });
});
