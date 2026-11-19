// Scores a saved report again against the current labels, without calling the
// model. Labels improve as unconfirmed findings are read, and a free tier
// allows too few requests to repeat a whole run each time one changes.
import { classifyFindings, describeLabels, foundIssueIds } from './match.js';
import { summarize } from './score.js';
import { type CaseOutcome, type EvalCase, type Report, reportSchema } from './types.js';

export function parseReport(json: unknown): Report {
  const parsed = reportSchema.safeParse(json);
  if (!parsed.success) {
    const problem = parsed.error.issues[0];
    throw new Error(
      `That file is not a report written by this script (${problem?.path.join('.') ?? 'unknown'}: ${problem?.message ?? 'invalid'})`,
    );
  }
  return parsed.data;
}

export function rescoreReport(report: Report, cases: EvalCase[]): Report {
  const byId = new Map(cases.map((evalCase) => [evalCase.id, evalCase]));

  const outcomes = report.cases.map((outcome): CaseOutcome => {
    const evalCase = byId.get(outcome.id);
    if (!evalCase) {
      throw new Error(`The report has the case "${outcome.id}", which is no longer in the dataset`);
    }
    const findings = classifyFindings(
      evalCase,
      outcome.findings.map((finding) => finding.issue),
    );
    return {
      ...outcome,
      ...describeLabels(evalCase),
      findings,
      foundIssueIds: foundIssueIds(findings),
    };
  });

  return { ...report, cases: outcomes, summary: summarize(outcomes, report.notRun.length) };
}
