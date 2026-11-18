// Formats the review as a pull request comment and keeps exactly one such
// comment per pull request, updating it on every new commit.
import type { GithubClient, PullRequestRef } from '../integrations/github.js';
import type { Analysis, SecretFinding, SkippedFile } from '../models/review.model.js';
import type { ReviewIssue, Severity } from '../schemas/review-result.schema.js';

// Hidden in the comment so the summary can be found again if the stored
// comment ID is lost.
export const SUMMARY_MARKER = '<!-- ai-pr-review:summary -->';

// GitHub rejects comments over 65,536 characters; leave room for the footer.
const MAX_COMMENT_CHARS = 60_000;
const MAX_LISTED_FILES = 10;
const SEVERITY_ORDER: Record<Severity, number> = { high: 0, medium: 1, low: 2 };

// Model and diff text are untrusted, and an `@name` in a comment notifies that
// user. A zero-width space keeps the text readable without pinging anyone.
function neutralizeMentions(text: string): string {
  return text.replace(/@(?=[A-Za-z0-9])/g, '@​');
}

function formatIssue(issue: ReviewIssue): string {
  const lines = [
    `**\`${issue.file}:${issue.line}\`** - ${issue.severity}, ${issue.category}`,
    '',
    neutralizeMentions(issue.comment),
  ];
  if (issue.suggestion) {
    lines.push('', `*Suggestion:* ${neutralizeMentions(issue.suggestion)}`);
  }
  return lines.join('\n');
}

function sortIssues(issues: ReviewIssue[]): ReviewIssue[] {
  return [...issues].sort(
    (a, b) =>
      SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity] || a.file.localeCompare(b.file),
  );
}

function describeSkipped(skipped: SkippedFile[]): string {
  const listed = skipped.slice(0, MAX_LISTED_FILES).map((file) => `\`${file.filename}\``);
  const remaining = skipped.length - listed.length;
  const more = remaining > 0 ? `, and ${remaining} more` : '';
  return `Skipped ${skipped.length} file(s) that are not worth reviewing (lockfiles, generated code, or no text diff): ${listed.join(', ')}${more}.`;
}

function describeSecrets(findings: SecretFinding[]): string {
  const places = findings.map(
    (finding) => `${finding.kind} in \`${finding.file}${finding.line ? `:${finding.line}` : ''}\``,
  );
  return `Possible secrets were found and redacted before analysis: ${places.join(', ')}. Treat them as exposed and rotate them; they remain in the commit history.`;
}

function buildNotes(analysis: Analysis): string[] {
  const notes: string[] = [];
  if (analysis.redactedSecrets.length > 0) notes.push(describeSecrets(analysis.redactedSecrets));
  if (analysis.skippedFiles.length > 0) notes.push(describeSkipped(analysis.skippedFiles));
  if (analysis.diffTruncated) {
    notes.push('The diff was too large and was truncated, so part of the change was not reviewed.');
  }
  return notes;
}

export function formatReviewComment(analysis: Analysis, headSha: string): string {
  const { result } = analysis;
  const header = [
    SUMMARY_MARKER,
    '## AI review',
    '',
    `**Risk: ${result.risk}** | **Score: ${result.score}/100** | **Issues: ${result.issues.length}**`,
    '',
    neutralizeMentions(result.summary),
  ].join('\n');

  const notes = buildNotes(analysis);
  const notesBlock =
    notes.length > 0 ? `\n\n**Notes**\n${notes.map((n) => `- ${n}`).join('\n')}` : '';
  const footer = `\n\n---\n<sub>Reviewed commit \`${headSha.slice(0, 7)}\` with \`${analysis.model}\`. ${analysis.filesReviewed} file(s) reviewed.</sub>`;

  const sections: string[] = [];
  let used = header.length + notesBlock.length + footer.length;
  const issues = sortIssues(result.issues);
  for (const issue of issues) {
    const section = formatIssue(issue);
    if (used + section.length > MAX_COMMENT_CHARS) break;
    used += section.length + 2;
    sections.push(section);
  }

  const omitted = issues.length - sections.length;
  const omittedNote =
    omitted > 0
      ? `\n\n*${omitted} more issue(s) were omitted to fit GitHub's comment size limit.*`
      : '';
  const issuesBlock = sections.length > 0 ? `\n\n### Issues\n\n${sections.join('\n\n')}` : '';

  return `${header}${issuesBlock}${omittedNote}${notesBlock}${footer}`;
}

// Updates the existing summary when there is one, otherwise creates it. The
// stored ID is tried first because it avoids listing every comment on the PR.
export async function upsertSummaryComment(
  github: GithubClient,
  ref: PullRequestRef,
  body: string,
  knownCommentId: number | null,
): Promise<number> {
  const existingId = knownCommentId ?? (await github.findSummaryComment(ref, SUMMARY_MARKER));
  if (existingId !== null && (await github.updateComment(ref, existingId, body))) {
    return existingId;
  }
  return github.createComment(ref, body);
}
