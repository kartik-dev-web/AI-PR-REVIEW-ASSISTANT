// Scores saved reports again against the current labels, without calling the
// model. Labels improve as unconfirmed findings are read, and a free tier
// allows too few requests to repeat a whole run each time one changes. A model
// that is slow or rate limited may need several runs to cover every case, so
// reports from separate runs can be combined here too.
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

// A case that was scored in one run is not run again in the next, so the
// newest outcome for each case wins, except that a case that failed never
// replaces one that was scored.
function betterOutcome(older: CaseOutcome | undefined, newer: CaseOutcome): CaseOutcome {
  return older?.error === null && newer.error !== null ? older : newer;
}

export function mergeReports(reports: Report[]): Report {
  const [first] = reports;
  if (!first) throw new Error('There is no report to score');
  const mixed = reports.find((report) => report.model !== first.model);
  if (mixed) {
    throw new Error(
      `Reports from different models cannot be combined (${first.model} and ${mixed.model})`,
    );
  }

  const byId = new Map<string, CaseOutcome>();
  for (const outcome of reports.flatMap((report) => report.cases)) {
    byId.set(outcome.id, betterOutcome(byId.get(outcome.id), outcome));
  }
  // Something one run left for later may have been done by another.
  const notRun = [...new Set(reports.flatMap((report) => report.notRun))].filter(
    (id) => !byId.has(id),
  );

  return {
    model: first.model,
    startedAt: reports.map((report) => report.startedAt).sort()[0] ?? first.startedAt,
    durationMs: reports.reduce((total, report) => total + report.durationMs, 0),
    cases: [...byId.values()],
    notRun,
    summary: summarize([...byId.values()], notRun.length),
  };
}

export function rescoreReports(reports: Report[], cases: EvalCase[]): Report {
  const merged = mergeReports(reports);
  const byId = new Map(cases.map((evalCase) => [evalCase.id, evalCase]));

  const outcomes = merged.cases.map((outcome): CaseOutcome => {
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

  return { ...merged, cases: outcomes, summary: summarize(outcomes, merged.notRun.length) };
}
