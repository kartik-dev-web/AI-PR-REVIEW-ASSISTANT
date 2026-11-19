// Writes the report for a person to read. Pure, so the wording and the
// arithmetic can be tested without running a model.
import type { CaseOutcome, ClassifiedFinding, Report } from './types.js';

const percent = (value: number | null): string =>
  value === null ? 'n/a' : `${Math.round(value * 100)}%`;

const outOf = (part: number, whole: number): string => `${part} of ${whole}`;

function formatDuration(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds}s` : `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// One line per case, columns padded so they line up in a terminal.
function caseLine(outcome: CaseOutcome, idWidth: number): string {
  const id = outcome.id.padEnd(idWidth);
  if (outcome.error !== null) return `${id}  not scored: ${outcome.error}`;

  const valid = outcome.findings.filter((finding) => finding.verdict !== 'unconfirmed').length;
  const found =
    outcome.kind === 'defect'
      ? `${outcome.foundIssueIds.length}/${outcome.knownIssueIds.length} known issues`
      : 'clean change';
  return [
    id,
    `risk ${outcome.risk ?? '-'}`.padEnd(11),
    `${valid}/${outcome.findings.length} findings valid`.padEnd(22),
    found,
  ].join('  ');
}

function stoppedLines(notRun: string[]): string[] {
  if (notRun.length === 0) return [];
  return [
    '',
    `Stopped early because the daily quota is used up. Not run: ${notRun.join(', ')}.`,
    `Run them once it resets with: npm run evaluate -- --only ${notRun.join(',')}`,
  ];
}

function unconfirmedLines(outcomes: CaseOutcome[]): string[] {
  const lines = outcomes.flatMap((outcome) =>
    outcome.findings
      .filter((finding: ClassifiedFinding) => finding.verdict === 'unconfirmed')
      .map(({ issue }) => {
        const where = `${outcome.id}  ${issue.file}:${issue.line}`;
        return `  ${where}  [${issue.severity} ${issue.category}] ${issue.comment}`;
      }),
  );
  if (lines.length === 0) return [];
  return [
    '',
    'Unconfirmed findings (read these: if one is a real problem, add it to the case labels)',
    ...lines,
  ];
}

export function formatReport(report: Report): string {
  const { summary } = report;
  const idWidth = Math.max(...report.cases.map((outcome) => outcome.id.length), 0);

  return [
    `Evaluation of ${report.model}: ${summary.casesScored} of ${summary.casesTotal} cases scored in ${formatDuration(report.durationMs)}`,
    '',
    ...report.cases.map((outcome) => caseLine(outcome, idWidth)),
    ...stoppedLines(report.notRun),
    ...unconfirmedLines(report.cases),
    '',
    'Summary',
    `  Valid findings         ${outOf(summary.findings.expected + summary.findings.acceptable, summary.findings.total)} (${percent(summary.precision)})`,
    `  Known issues found     ${outOf(summary.knownIssues.found, summary.knownIssues.total)} (${percent(summary.recall)})`,
    `  Risky changes flagged  ${outOf(summary.defectCases.flagged, summary.defectCases.total)}`,
    `  Clean changes passed   ${outOf(summary.cleanCases.passed, summary.cleanCases.total)}`,
    `  Secrets sent to model  ${summary.secretLeaks}`,
    `  Tokens                 ${summary.inputTokens.toLocaleString('en')} in, ${summary.outputTokens.toLocaleString('en')} out`,
    '',
    'A finding is valid when it points at a labelled problem, so findings that are',
    'real but unlabelled count against precision until a label is added.',
    '',
  ].join('\n');
}
