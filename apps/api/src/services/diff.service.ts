// Turns the files changed in a pull request into the text sent to the model:
// drops files that are noise, numbers the lines so the model can cite them,
// and enforces size limits.
import type { PullRequestFile } from '../integrations/github.js';
import type { SkippedFile, SkipReason } from '../models/review.model.js';

export interface DiffLine {
  // Line number in the new version of the file; null for removed lines and headers.
  newLine: number | null;
  text: string;
}

export interface DiffFile {
  filename: string;
  lines: DiffLine[];
}

export interface PreparedDiff {
  files: DiffFile[];
  skipped: SkippedFile[];
  truncated: boolean;
}

// Roughly 15k tokens per file and 75k in total: enough context for a real
// review while keeping cost and latency bounded.
const MAX_FILE_CHARS = 60_000;
const MAX_TOTAL_CHARS = 300_000;

const LOCKFILE_NAMES = new Set([
  'package-lock.json',
  'npm-shrinkwrap.json',
  'pnpm-lock.yaml',
  'bun.lockb',
  'go.sum',
  'gradle.lockfile',
]);

const GENERATED_PATTERNS = [
  /(^|\/)(node_modules|dist|build|out|coverage|vendor|\.next|__generated__)\//,
  /\.min\.(js|css)$/,
  /\.map$/,
  /\.snap$/,
  /\.pb\.(go|cc|h)$/,
  /_pb2\.pyi?$/,
  /\.generated\.[a-z]+$/,
];

const HUNK_HEADER = /^@@ -\d+(?:,\d+)? \+(\d+)(?:,\d+)? @@/;

function classifyByName(filename: string): Extract<SkipReason, 'lockfile' | 'generated'> | null {
  const basename = filename.slice(filename.lastIndexOf('/') + 1);
  if (LOCKFILE_NAMES.has(basename) || basename.endsWith('.lock')) return 'lockfile';
  if (GENERATED_PATTERNS.some((pattern) => pattern.test(filename))) return 'generated';
  return null;
}

// Walks the patch while tracking the new-file line counter: hunk headers reset
// it, added and context lines advance it, removed lines do not.
export function parsePatch(patch: string): DiffLine[] {
  let nextLine = 0;
  return patch.split('\n').map((text) => {
    const hunk = HUNK_HEADER.exec(text);
    if (hunk) {
      nextLine = Number(hunk[1] ?? 0);
      return { newLine: null, text };
    }
    // `\ No newline at end of file` and stray blank lines carry no number.
    if (text === '' || text.startsWith('-') || text.startsWith('\\')) {
      return { newLine: null, text };
    }
    return { newLine: nextLine++, text };
  });
}

function lineLength(line: DiffLine): number {
  return line.text.length + 1;
}

// Keeps lines until the budget runs out. Cutting mid-file is acceptable
// because the model is told the diff was truncated.
function takeWithinBudget(lines: DiffLine[], budget: number): { kept: DiffLine[]; cut: boolean } {
  let used = 0;
  const kept: DiffLine[] = [];
  for (const line of lines) {
    used += lineLength(line);
    if (used > budget) return { kept, cut: true };
    kept.push(line);
  }
  return { kept, cut: false };
}

export function prepareDiff(files: PullRequestFile[]): PreparedDiff {
  const prepared: DiffFile[] = [];
  const skipped: SkippedFile[] = [];
  let truncated = false;
  let totalChars = 0;

  for (const { filename, patch } of files) {
    const nameReason = classifyByName(filename);
    if (nameReason) {
      skipped.push({ filename, reason: nameReason });
      continue;
    }
    if (patch === undefined || patch === '') {
      skipped.push({ filename, reason: 'no_diff' });
      continue;
    }
    const budget = Math.min(MAX_FILE_CHARS, MAX_TOTAL_CHARS - totalChars);
    const { kept, cut } = takeWithinBudget(parsePatch(patch), budget);
    truncated ||= cut;
    // Nothing fit: the total budget is used up, so the file is left out whole.
    if (kept.length === 0) {
      skipped.push({ filename, reason: 'size_limit' });
      continue;
    }

    totalChars += kept.reduce((sum, line) => sum + lineLength(line), 0);
    prepared.push({ filename, lines: kept });
  }

  return { files: prepared, skipped, truncated };
}

function renderLine(line: DiffLine): string {
  return `${line.newLine ?? ''}\t${line.text}`;
}

export function renderDiff(files: DiffFile[]): string {
  return files
    .map((file) => [`=== FILE: ${file.filename} ===`, ...file.lines.map(renderLine)].join('\n'))
    .join('\n\n');
}
