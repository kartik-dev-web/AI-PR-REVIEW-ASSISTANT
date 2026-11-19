import { describe, expect, it } from 'vitest';
import { formatReport } from '../../../evaluation/report.js';
import { summarize } from '../../../evaluation/score.js';
import type { CaseOutcome, Report } from '../../../evaluation/types.js';
import { finding } from '../../helpers/evaluation.js';

function outcome(overrides: Partial<CaseOutcome> = {}): CaseOutcome {
  return {
    id: 'sql-injection',
    kind: 'defect',
    knownIssueIds: ['a'],
    error: null,
    quotaExhausted: false,
    attempts: 1,
    risk: 'high',
    score: 40,
    findings: [{ issue: finding(), verdict: 'expected', matchedIssueId: 'a' }],
    foundIssueIds: ['a'],
    leakedSecrets: 0,
    inputTokens: 1200,
    outputTokens: 300,
    durationMs: 2000,
    ...overrides,
  };
}

const reportOf = (...cases: CaseOutcome[]): Report => reportWith(cases, []);

const reportWith = (cases: CaseOutcome[], notRun: string[]): Report => ({
  model: 'test-model',
  startedAt: '2026-01-01T00:00:00.000Z',
  durationMs: 75_000,
  cases,
  notRun,
  summary: summarize(cases, notRun.length),
});

describe('formatReport', () => {
  it('states how many findings are valid and how many known issues were found', () => {
    const text = formatReport(
      reportOf(
        outcome(),
        outcome({
          id: 'n-plus-one',
          findings: [{ issue: finding(), verdict: 'unconfirmed', matchedIssueId: null }],
          foundIssueIds: [],
        }),
      ),
    );

    expect(text).toContain('Valid findings         1 of 2 (50%)');
    expect(text).toContain('Known issues found     1 of 2 (50%)');
  });

  it('names the model and how long the run took', () => {
    expect(formatReport(reportOf(outcome()))).toContain(
      'Evaluation of test-model: 1 of 1 cases scored in 1m 15s',
    );
  });

  it('shows one line per case with its verdict and findings', () => {
    const text = formatReport(reportOf(outcome()));

    expect(text).toMatch(/sql-injection\s+risk high\s+1\/1 findings valid\s+1\/1 known issues/);
  });

  it('describes a clean change as such', () => {
    const clean = outcome({
      id: 'docs',
      kind: 'clean',
      knownIssueIds: [],
      foundIssueIds: [],
      findings: [],
      risk: 'low',
    });

    expect(formatReport(reportOf(clean))).toMatch(
      /docs\s+risk low\s+0\/0 findings valid\s+clean change/,
    );
  });

  it('lists unconfirmed findings so a person can read them', () => {
    const unconfirmed = outcome({
      findings: [
        {
          issue: finding({ file: 'src/x.ts', line: 7, comment: 'Possible null.' }),
          verdict: 'unconfirmed',
          matchedIssueId: null,
        },
      ],
    });

    const text = formatReport(reportOf(unconfirmed));

    expect(text).toContain('Unconfirmed findings');
    expect(text).toContain('sql-injection  src/x.ts:7  [high security] Possible null.');
  });

  it('has no unconfirmed section when every finding is valid', () => {
    expect(formatReport(reportOf(outcome()))).not.toContain('Unconfirmed findings');
  });

  it('says why a case was not scored and does not count it', () => {
    const failed = outcome({ id: 'broken', error: 'LLM request failed (429)', findings: [] });

    const text = formatReport(reportOf(outcome(), failed));

    expect(text).toMatch(/broken\s+not scored: LLM request failed \(429\)/);
    expect(text).toContain('1 of 2 cases scored');
  });

  it('says what was left out when the run stopped early, and how to run it later', () => {
    const stopped = outcome({
      id: 'broken',
      error: "The LLM's daily request quota is used up; it frees up in 1h28m36s",
      quotaExhausted: true,
      findings: [],
    });

    const text = formatReport(reportWith([outcome(), stopped], ['later-one', 'later-two']));

    expect(text).toContain('Stopped early because the daily quota is used up.');
    expect(text).toContain('Not run: later-one, later-two.');
    expect(text).toContain('npm run evaluate -- --only later-one,later-two');
    expect(text).toContain('1 of 4 cases scored');
  });

  it('has no stopped-early section when everything ran', () => {
    expect(formatReport(reportOf(outcome()))).not.toContain('Stopped early');
  });

  it('writes n/a instead of a percentage when there is nothing to divide', () => {
    const none = outcome({ kind: 'clean', knownIssueIds: [], foundIssueIds: [], findings: [] });

    expect(formatReport(reportOf(none))).toContain('Valid findings         0 of 0 (n/a)');
  });

  it('reports secrets that reached the model and the tokens used', () => {
    const text = formatReport(reportOf(outcome({ leakedSecrets: 2 })));

    expect(text).toContain('Secrets sent to model  2');
    expect(text).toContain('Tokens                 1,200 in, 300 out');
  });
});
