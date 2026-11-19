// Reads a multi-file diff as `git diff` writes it and returns the files in the
// shape GitHub's API gives the worker: a name and a patch that starts at its
// first hunk. Cases are stored as plain diffs because they are easy to read
// and to produce with git.
import type { PullRequestFile } from '../src/integrations/github.js';

const FILE_HEADER = /^diff --git a\/.+ b\/(.+)$/;
const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/;

export function splitDiff(text: string): PullRequestFile[] {
  const files: PullRequestFile[] = [];
  let filename: string | null = null;
  let patch: string[] = [];

  const finish = (): void => {
    if (filename === null) return;
    files.push(patch.length > 0 ? { filename, patch: patch.join('\n') } : { filename });
  };

  // A trailing newline would otherwise add an empty line to the last patch.
  for (const line of text.replace(/\n$/, '').split('\n')) {
    const header = FILE_HEADER.exec(line);
    if (header) {
      finish();
      filename = header[1] ?? null;
      patch = [];
    } else if (filename !== null && (patch.length > 0 || line.startsWith('@@'))) {
      // Everything before the first hunk (index, ---, +++) is not part of a patch.
      patch.push(line);
    }
  }
  finish();
  return files;
}

// Hunk headers state how many lines each hunk has. Hand-edited diffs drift
// from them easily, and git would refuse such a patch, so a mismatch is a
// mistake in the case rather than something to review around.
export function hunkProblems(patch: string): string[] {
  const problems: string[] = [];
  let expected: { old: number; added: number } | null = null;
  let seen = { old: 0, added: 0 };

  const close = (): void => {
    if (expected && (expected.old !== seen.old || expected.added !== seen.added)) {
      problems.push(
        `a hunk says it has ${expected.old} old and ${expected.added} new lines but has ${seen.old} and ${seen.added}`,
      );
    }
  };

  for (const line of patch.split('\n')) {
    const hunk = HUNK_HEADER.exec(line);
    if (hunk) {
      close();
      expected = { old: Number(hunk[1] ?? 1), added: Number(hunk[2] ?? 1) };
      seen = { old: 0, added: 0 };
    } else if (line.startsWith('+')) {
      seen.added += 1;
    } else if (line.startsWith('-')) {
      seen.old += 1;
    } else if (!line.startsWith('\\')) {
      seen = { old: seen.old + 1, added: seen.added + 1 };
    }
  }
  close();
  return problems;
}
