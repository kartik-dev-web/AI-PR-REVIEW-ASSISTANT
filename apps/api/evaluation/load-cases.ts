// Reads the case directories and checks each one before anything is sent to a
// model. A label that points at nothing would quietly lower the score of a
// perfect reviewer, so inconsistent cases stop the run instead.
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { PullRequestFile } from '../src/integrations/github.js';
import { parsePatch } from '../src/services/diff.service.js';
import { type CaseDefinition, caseSchema } from './case-schema.js';
import { hunkProblems, splitDiff } from './split-diff.js';
import type { EvalCase } from './types.js';

export class InvalidCasesError extends Error {
  constructor(problems: string[]) {
    super(`The evaluation cases are inconsistent:\n${problems.map((p) => `  - ${p}`).join('\n')}`);
    this.name = 'InvalidCasesError';
  }
}

interface Labelled {
  file: string;
  lines: [number, number];
}

function diffProblems(files: PullRequestFile[]): string[] {
  if (files.length === 0) return ['change.diff contains no files'];
  return files.flatMap(({ filename, patch }) =>
    hunkProblems(patch ?? '').map((problem) => `${filename}: ${problem}`),
  );
}

// A label has to point at lines the model is actually shown, or no reviewer
// could ever be credited for it.
function labelProblems(definition: CaseDefinition, files: PullRequestFile[]): string[] {
  const shown = new Map(
    files.map(({ filename, patch }) => [
      filename,
      new Set(parsePatch(patch ?? '').flatMap((line) => line.newLine ?? [])),
    ]),
  );

  const check = (label: Labelled, name: string): string[] => {
    const lines = shown.get(label.file);
    if (!lines) return [`${name} names ${label.file}, which is not in the diff`];
    const [start, end] = label.lines;
    const visible = [...lines].some((line) => line >= start && line <= end);
    return visible
      ? []
      : [`${name} points at lines ${start}-${end} of ${label.file}, which the diff does not show`];
  };

  const ids = definition.issues.map((issue) => issue.id);
  const duplicates = ids.filter((id, index) => ids.indexOf(id) !== index);
  return [
    ...duplicates.map((id) => `the issue id "${id}" is used twice`),
    ...definition.issues.flatMap((issue) => check(issue, `issue "${issue.id}"`)),
    ...definition.acceptable.flatMap((label, index) =>
      check(label, `acceptable finding ${index + 1}`),
    ),
  ];
}

// A planted secret that is not in the diff would make the leak check pass
// without proving anything.
function secretProblems(definition: CaseDefinition, files: PullRequestFile[]): string[] {
  return definition.secrets
    .filter((secret) => !files.some((file) => file.patch?.includes(secret)))
    .map(() => 'a planted secret does not appear in the diff');
}

async function loadCase(
  dir: string,
  id: string,
): Promise<{ loaded?: EvalCase; problems: string[] }> {
  const [rawCase, diff] = await Promise.all([
    readFile(join(dir, id, 'case.json'), 'utf8'),
    readFile(join(dir, id, 'change.diff'), 'utf8'),
  ]);

  let json: unknown;
  try {
    json = JSON.parse(rawCase);
  } catch {
    return { problems: [`${id}: case.json is not valid JSON`] };
  }
  const parsed = caseSchema.safeParse(json);
  if (!parsed.success) {
    return {
      problems: parsed.error.issues.map(
        (issue) => `${id}: ${issue.path.join('.')}: ${issue.message}`,
      ),
    };
  }

  const files = splitDiff(diff);
  const problems = [
    ...diffProblems(files),
    ...labelProblems(parsed.data, files),
    ...secretProblems(parsed.data, files),
  ].map((problem) => `${id}: ${problem}`);
  return { loaded: { ...parsed.data, id, files }, problems };
}

export async function loadCases(dir: string): Promise<EvalCase[]> {
  const entries = await readdir(dir, { withFileTypes: true });
  const ids = entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

  const cases: EvalCase[] = [];
  const problems: string[] = [];
  for (const id of ids) {
    const result = await loadCase(dir, id);
    problems.push(...result.problems);
    if (result.loaded) cases.push(result.loaded);
  }

  if (problems.length > 0) throw new InvalidCasesError(problems);
  return cases;
}
