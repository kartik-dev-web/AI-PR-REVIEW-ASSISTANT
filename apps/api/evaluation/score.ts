// Turns the outcome of every case into the numbers the report is about.
import type { CaseOutcome, Summary } from './types.js';

function ratio(part: number, whole: number): number | null {
  return whole === 0 ? null : part / whole;
}

const sum = (values: number[]): number => values.reduce((total, value) => total + value, 0);

// Cases that could not be scored (the model never answered) are left out of
// every figure but the counts: scoring them as misses would measure the
// provider's rate limit, not the reviewer. Cases the run never reached count
// towards the total only.
export function summarize(outcomes: CaseOutcome[], notRun = 0): Summary {
  const scored = outcomes.filter((outcome) => outcome.error === null);
  const findings = scored.flatMap((outcome) => outcome.findings);
  const count = (verdict: 'expected' | 'acceptable' | 'unconfirmed'): number =>
    findings.filter((finding) => finding.verdict === verdict).length;

  const defects = scored.filter((outcome) => outcome.kind === 'defect');
  const clean = scored.filter((outcome) => outcome.kind === 'clean');
  const knownTotal = sum(defects.map((outcome) => outcome.knownIssueIds.length));
  const knownFound = sum(defects.map((outcome) => outcome.foundIssueIds.length));
  const valid = count('expected') + count('acceptable');

  return {
    casesTotal: outcomes.length + notRun,
    casesScored: scored.length,
    findings: {
      total: findings.length,
      expected: count('expected'),
      acceptable: count('acceptable'),
      unconfirmed: count('unconfirmed'),
    },
    precision: ratio(valid, findings.length),
    knownIssues: { total: knownTotal, found: knownFound },
    recall: ratio(knownFound, knownTotal),
    // A change with known defects is flagged when the reviewer does not call
    // it low risk; a clean one passes when it does.
    defectCases: {
      total: defects.length,
      flagged: defects.filter((outcome) => outcome.risk !== 'low').length,
    },
    cleanCases: {
      total: clean.length,
      passed: clean.filter((outcome) => outcome.risk === 'low').length,
    },
    secretLeaks: sum(outcomes.map((outcome) => outcome.leakedSecrets)),
    inputTokens: sum(outcomes.map((outcome) => outcome.inputTokens)),
    outputTokens: sum(outcomes.map((outcome) => outcome.outputTokens)),
  };
}
