import { describe, expect, it } from 'vitest';
import { mergeReports, parseReport, rescoreReports } from '../../../evaluation/rescore.js';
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
    const rescored = rescoreReports([saved], [relabelled]);

    expect(rescored.summary.findings).toMatchObject({ expected: 1, acceptable: 1, unconfirmed: 0 });
    expect(rescored.summary.precision).toBe(1);
  });

  it('follows a change in which problems a case has', async () => {
    const saved = parseReport(await savedReport(reviewJson()));

    const clean = rescoreReports([saved], [evalCase({ id: 'case-1', issues: [] })]);

    expect(clean.cases[0]).toMatchObject({ kind: 'clean', knownIssueIds: [], foundIssueIds: [] });
    expect(clean.summary.knownIssues).toEqual({ total: 0, found: 0 });
  });

  it('keeps everything that came from the run itself', async () => {
    const saved = parseReport(await savedReport(reviewJson({ risk: 'medium', score: 61 })));

    const rescored = rescoreReports([saved], [evalCase({ id: 'case-1' })]);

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

    const rescored = rescoreReports([saved], [evalCase({ id: 'case-1' })]);

    expect(rescored.notRun).toEqual(['later']);
    expect(rescored.summary.casesTotal).toBe(2);
  });

  it('refuses a report with a case the dataset no longer has', async () => {
    const saved = parseReport(await savedReport(reviewJson()));

    expect(() => rescoreReports([saved], [evalCase({ id: 'another' })])).toThrow(
      /"case-1", which is no longer in the dataset/,
    );
  });
});

describe('mergeReports', () => {
  // A run over one case, as it comes back from a file.
  async function reportFor(id: string, reply: string | Error, model = 'test-model') {
    const report = await runEvaluation(scriptedLlm(reply), [evalCase({ id })], {
      ...options,
      model,
    });
    return parseReport(JSON.parse(JSON.stringify(report)));
  }

  it('combines runs that covered different cases', async () => {
    const merged = mergeReports([
      await reportFor('one', reviewJson()),
      await reportFor('two', reviewJson()),
    ]);

    expect(merged.cases.map((outcome) => outcome.id)).toEqual(['one', 'two']);
    expect(merged.summary).toMatchObject({ casesTotal: 2, casesScored: 2 });
  });

  it('takes the later outcome when a case was scored in two runs', async () => {
    const earlier = await reportFor('one', reviewJson({ risk: 'low', score: 90 }));
    const later = await reportFor('one', reviewJson({ risk: 'high', score: 20 }));

    const merged = mergeReports([earlier, later]);

    expect(merged.cases).toHaveLength(1);
    expect(merged.cases[0]).toMatchObject({ risk: 'high', score: 20 });
  });

  it('lets a later success replace an earlier failure', async () => {
    const failed = await reportFor('one', new Error('timed out'));
    const scored = await reportFor('one', reviewJson());

    expect(mergeReports([failed, scored]).cases[0]?.error).toBeNull();
  });

  it('does not let a later failure replace an earlier success', async () => {
    const scored = await reportFor('one', reviewJson());
    const failed = await reportFor('one', new Error('timed out'));

    expect(mergeReports([scored, failed]).cases[0]?.error).toBeNull();
  });

  it('forgets cases that a later run went on to do', async () => {
    const stopped = { ...(await reportFor('one', reviewJson())), notRun: ['two', 'three'] };
    const rest = await reportFor('two', reviewJson());

    expect(mergeReports([stopped, rest]).notRun).toEqual(['three']);
  });

  it('adds up how long the runs took and keeps the earliest start', async () => {
    const first = { ...(await reportFor('one', reviewJson())), durationMs: 1_000 };
    const second = {
      ...(await reportFor('two', reviewJson())),
      durationMs: 2_500,
      startedAt: '2020-01-01T00:00:00.000Z',
    };

    const merged = mergeReports([first, second]);

    expect(merged.durationMs).toBe(3_500);
    expect(merged.startedAt).toBe('2020-01-01T00:00:00.000Z');
  });

  it('refuses to mix models, since their scores cannot be compared', async () => {
    const a = await reportFor('one', reviewJson(), 'model-a');
    const b = await reportFor('two', reviewJson(), 'model-b');

    expect(() => mergeReports([a, b])).toThrow(/different models cannot be combined/);
  });

  it('has nothing to score without a report', () => {
    expect(() => mergeReports([])).toThrow(/no report to score/);
  });
});
