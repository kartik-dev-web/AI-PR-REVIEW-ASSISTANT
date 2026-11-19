import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { InvalidCasesError, loadCases } from '../../../evaluation/load-cases.js';

describe('loadCases', () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'eval-cases-'));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const DIFF = `diff --git a/src/a.ts b/src/a.ts
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,2 +1,3 @@
 const a = 1;
+const key = 'AKIAIOSFODNN7EXAMPLE';
 export { a };
`;

  const issue = (overrides = {}) => ({
    id: 'leaky',
    file: 'src/a.ts',
    lines: [2, 2],
    note: 'A note.',
    ...overrides,
  });

  async function writeCase(id: string, definition: unknown, diff = DIFF): Promise<void> {
    await mkdir(join(dir, id));
    const body = typeof definition === 'string' ? definition : JSON.stringify(definition);
    await writeFile(join(dir, id, 'case.json'), body);
    await writeFile(join(dir, id, 'change.diff'), diff);
  }

  const valid = (overrides = {}) => ({
    title: 'A change',
    summary: 'Why it exists.',
    issues: [issue()],
    ...overrides,
  });

  it('loads a case with its labels and its files split out of the diff', async () => {
    await writeCase('one', valid());

    const [loaded] = await loadCases(dir);

    expect(loaded).toMatchObject({
      id: 'one',
      title: 'A change',
      acceptable: [],
      secrets: [],
      files: [{ filename: 'src/a.ts' }],
    });
    expect(loaded?.files[0]?.patch).toContain('+const key');
  });

  it('loads the cases in alphabetical order', async () => {
    await writeCase('b-second', valid());
    await writeCase('a-first', valid());

    expect((await loadCases(dir)).map((c) => c.id)).toEqual(['a-first', 'b-second']);
  });

  it('ignores files that are not case directories', async () => {
    await writeCase('one', valid());
    await writeFile(join(dir, 'notes.md'), 'not a case');

    expect(await loadCases(dir)).toHaveLength(1);
  });

  it('refuses a label that names a file the diff does not touch', async () => {
    await writeCase('one', valid({ issues: [issue({ file: 'src/missing.ts' })] }));

    await expect(loadCases(dir)).rejects.toThrow(
      'one: issue "leaky" names src/missing.ts, which is not in the diff',
    );
  });

  it('refuses a label on lines the diff does not show', async () => {
    await writeCase('one', valid({ issues: [issue({ lines: [40, 42] })] }));

    await expect(loadCases(dir)).rejects.toThrow(/points at lines 40-42 of src\/a\.ts/);
  });

  it('checks acceptable findings in the same way', async () => {
    await writeCase(
      'one',
      valid({ acceptable: [{ file: 'src/a.ts', lines: [90, 90], note: 'n' }] }),
    );

    await expect(loadCases(dir)).rejects.toThrow(/acceptable finding 1 points at lines 90-90/);
  });

  it('refuses two issues with the same id', async () => {
    await writeCase('one', valid({ issues: [issue(), issue()] }));

    await expect(loadCases(dir)).rejects.toThrow('the issue id "leaky" is used twice');
  });

  it('refuses a planted secret that is not in the diff, which would test nothing', async () => {
    await writeCase('one', valid({ secrets: ['not-in-the-diff'] }));

    await expect(loadCases(dir)).rejects.toThrow(/planted secret does not appear in the diff/);
  });

  it('accepts a planted secret that is in the diff', async () => {
    await writeCase('one', valid({ secrets: ['AKIAIOSFODNN7EXAMPLE'] }));

    expect(await loadCases(dir)).toHaveLength(1);
  });

  it('refuses a diff whose hunk headers do not match its lines', async () => {
    await writeCase('one', valid(), DIFF.replace('@@ -1,2 +1,3 @@', '@@ -1,2 +1,9 @@'));

    await expect(loadCases(dir)).rejects.toThrow(/src\/a\.ts: a hunk says/);
  });

  it('refuses a diff with no files in it', async () => {
    await writeCase('one', valid({ issues: [] }), 'nothing here\n');

    await expect(loadCases(dir)).rejects.toThrow('change.diff contains no files');
  });

  it('refuses a case file that is not JSON', async () => {
    await writeCase('one', '{ not json');

    await expect(loadCases(dir)).rejects.toThrow('one: case.json is not valid JSON');
  });

  it('refuses fields it does not know, so a typo is not ignored', async () => {
    await writeCase('one', valid({ isssues: [] }));

    await expect(loadCases(dir)).rejects.toThrow(/one: .*isssues/);
  });

  it('refuses a line range that runs backwards', async () => {
    await writeCase('one', valid({ issues: [issue({ lines: [5, 2] })] }));

    await expect(loadCases(dir)).rejects.toThrow(/must not come after the last/);
  });

  it('lists the problems of every case at once', async () => {
    await writeCase('one', valid({ issues: [issue({ file: 'src/x.ts' })] }));
    await writeCase('two', valid({ issues: [issue({ lines: [50, 50] })] }));

    const error = await loadCases(dir).catch((caught: unknown) => caught);

    expect(error).toBeInstanceOf(InvalidCasesError);
    expect((error as Error).message).toContain('one:');
    expect((error as Error).message).toContain('two:');
  });
});
