import { describe, expect, it } from 'vitest';
import { summarize } from '../../../evaluation/score.js';
import type { CaseOutcome, ClassifiedFinding, FindingVerdict } from '../../../evaluation/types.js';
import { finding } from '../../helpers/evaluation.js';

const classified = (
  verdict: FindingVerdict,
  matchedIssueId: string | null = null,
): ClassifiedFinding => ({
  issue: finding(),
  verdict,
  matchedIssueId,
});

function outcome(overrides: Partial<CaseOutcome> = {}): CaseOutcome {
  return {
    id: 'case',
    kind: 'defect',
    knownIssueIds: ['a'],
    error: null,
    quotaExhausted: false,
    attempts: 1,
    risk: 'high',
    score: 40,
    findings: [classified('expected', 'a')],
    foundIssueIds: ['a'],
    leakedSecrets: 0,
    inputTokens: 100,
    outputTokens: 20,
    durationMs: 1000,
    ...overrides,
  };
}

describe('summarize', () => {
  it('measures precision as valid findings over all findings', () => {
    const summary = summarize([
      outcome({
        findings: [
          classified('expected', 'a'),
          classified('acceptable'),
          classified('unconfirmed'),
        ],
      }),
      outcome({ findings: [classified('unconfirmed')] }),
    ]);

    expect(summary.findings).toEqual({ total: 4, expected: 1, acceptable: 1, unconfirmed: 2 });
    expect(summary.precision).toBe(0.5);
  });

  it('measures recall as known issues found over known issues', () => {
    const summary = summarize([
      outcome({ knownIssueIds: ['a', 'b'], foundIssueIds: ['a'] }),
      outcome({ knownIssueIds: ['c'], foundIssueIds: ['c'] }),
    ]);

    expect(summary.knownIssues).toEqual({ total: 3, found: 2 });
    expect(summary.recall).toBeCloseTo(2 / 3);
  });

  it('has no precision without findings and no recall without known issues', () => {
    const summary = summarize([
      outcome({ kind: 'clean', knownIssueIds: [], foundIssueIds: [], findings: [], risk: 'low' }),
    ]);

    expect(summary.precision).toBeNull();
    expect(summary.recall).toBeNull();
  });

  it('counts a risky change as flagged unless the model called it low risk', () => {
    const summary = summarize([
      outcome({ risk: 'high' }),
      outcome({ risk: 'medium' }),
      outcome({ risk: 'low' }),
    ]);

    expect(summary.defectCases).toEqual({ total: 3, flagged: 2 });
  });

  it('counts a clean change as passed only when the model called it low risk', () => {
    const clean: Partial<CaseOutcome> = {
      kind: 'clean',
      knownIssueIds: [],
      foundIssueIds: [],
      findings: [],
    };

    const summary = summarize([
      outcome({ ...clean, risk: 'low' }),
      outcome({ ...clean, risk: 'medium' }),
    ]);

    expect(summary.cleanCases).toEqual({ total: 2, passed: 1 });
  });

  it('leaves cases that could not be scored out of every figure but the counts', () => {
    const failed = outcome({
      error: 'rate limited',
      risk: null,
      findings: [],
      foundIssueIds: [],
      inputTokens: 0,
      outputTokens: 0,
    });

    const summary = summarize([outcome(), failed]);

    expect(summary.casesTotal).toBe(2);
    expect(summary.casesScored).toBe(1);
    expect(summary.knownIssues).toEqual({ total: 1, found: 1 });
    expect(summary.defectCases).toEqual({ total: 1, flagged: 1 });
  });

  it('counts cases the run never reached towards the total only', () => {
    const summary = summarize([outcome()], 4);

    expect(summary).toMatchObject({ casesTotal: 5, casesScored: 1 });
    expect(summary.knownIssues).toEqual({ total: 1, found: 1 });
  });

  it('adds up tokens and secret leaks over every case', () => {
    const summary = summarize([
      outcome({ leakedSecrets: 1, inputTokens: 100, outputTokens: 10 }),
      outcome({ leakedSecrets: 2, inputTokens: 50, outputTokens: 5 }),
    ]);

    expect(summary).toMatchObject({ secretLeaks: 3, inputTokens: 150, outputTokens: 15 });
  });
});
