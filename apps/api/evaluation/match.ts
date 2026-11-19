// Decides which of a reviewer's findings are valid by comparing them with the
// labels of a case. A finding is valid when it points at a labelled problem:
// same file, a line close to the labelled lines, and a category that fits.
import type { ReviewIssue } from '../src/schemas/review-result.schema.js';
import type { AcceptableFinding, KnownIssue } from './case-schema.js';
import type { CaseOutcome, ClassifiedFinding, EvalCase } from './types.js';

// Models cite the nearest line they are shown, which is often a line or two
// away from the one a person would pick.
export const LINE_TOLERANCE = 2;

// A comment about missing tests or style is not a finding about a defect, even
// when it lands on the defect's line. A label that names no categories
// therefore ignores these two; a label can still ask for them by name.
const NOT_DEFECTS: readonly ReviewIssue['category'][] = ['testing', 'style'];

interface Labels {
  issues: KnownIssue[];
  acceptable: AcceptableFinding[];
  acceptedCategories: ReviewIssue['category'][];
}

// Models sometimes write "./src/a.ts" for "src/a.ts".
const normalizePath = (path: string): string => path.replace(/^\.\//, '');

function distanceTo(label: { lines: [number, number] }, line: number): number {
  const [start, end] = label.lines;
  if (line < start) return start - line;
  return line > end ? line - end : 0;
}

function isNear(label: AcceptableFinding, issue: ReviewIssue): boolean {
  return (
    normalizePath(label.file) === normalizePath(issue.file) &&
    distanceTo(label, issue.line) <= LINE_TOLERANCE
  );
}

function categoryFits(label: KnownIssue, issue: ReviewIssue): boolean {
  return label.categories
    ? label.categories.includes(issue.category)
    : !NOT_DEFECTS.includes(issue.category);
}

function matchKnownIssue(known: KnownIssue[], issue: ReviewIssue): KnownIssue | null {
  const candidates = known.filter((label) => isNear(label, issue) && categoryFits(label, issue));
  // Two labels can be close together; the nearer one is the likelier target.
  candidates.sort((a, b) => distanceTo(a, issue.line) - distanceTo(b, issue.line));
  return candidates[0] ?? null;
}

export function classifyFindings(labels: Labels, findings: ReviewIssue[]): ClassifiedFinding[] {
  return findings.map((issue): ClassifiedFinding => {
    const known = matchKnownIssue(labels.issues, issue);
    if (known) return { issue, verdict: 'expected', matchedIssueId: known.id };
    if (
      labels.acceptable.some((label) => isNear(label, issue)) ||
      labels.acceptedCategories.includes(issue.category)
    ) {
      return { issue, verdict: 'acceptable', matchedIssueId: null };
    }
    return { issue, verdict: 'unconfirmed', matchedIssueId: null };
  });
}

// The labelled problems that at least one finding pointed at.
export function foundIssueIds(classified: ClassifiedFinding[]): string[] {
  const ids = classified.flatMap((finding) => finding.matchedIssueId ?? []);
  return [...new Set(ids)];
}

// What the labels say a case is: a change with known defects, or a clean one.
export function describeLabels(
  evalCase: Pick<EvalCase, 'issues'>,
): Pick<CaseOutcome, 'kind' | 'knownIssueIds'> {
  return {
    kind: evalCase.issues.length > 0 ? 'defect' : 'clean',
    knownIssueIds: evalCase.issues.map((issue) => issue.id),
  };
}
