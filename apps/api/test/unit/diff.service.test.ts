import { describe, expect, it } from 'vitest';
import { parsePatch, prepareDiff, renderDiff } from '../../src/services/diff.service.js';

const SIMPLE_PATCH = [
  '@@ -10,3 +10,4 @@ function a() {',
  ' const a = 1;',
  '-const b = 2;',
  '+const b = 3;',
  '+const c = 4;',
  ' return a;',
].join('\n');

function patchOfSize(chars: number): string {
  const line = `+${'x'.repeat(98)}`;
  return ['@@ -1,1 +1,1 @@', ...Array.from({ length: Math.ceil(chars / 100) }, () => line)].join(
    '\n',
  );
}

describe('parsePatch', () => {
  it('numbers added and context lines by their position in the new file', () => {
    const lines = parsePatch(SIMPLE_PATCH);

    expect(lines.map((line) => line.newLine)).toEqual([null, 10, null, 11, 12, 13]);
  });

  it('restarts numbering at each hunk header', () => {
    const lines = parsePatch(['@@ -1,1 +1,1 @@', '+a', '@@ -40,1 +50,1 @@', '+b'].join('\n'));

    expect(lines.map((line) => line.newLine)).toEqual([null, 1, null, 50]);
  });

  it('gives the no-newline marker no line number', () => {
    const lines = parsePatch(['@@ -1 +1 @@', '+a', '\\ No newline at end of file'].join('\n'));

    expect(lines.map((line) => line.newLine)).toEqual([null, 1, null]);
  });
});

describe('prepareDiff', () => {
  it('keeps ordinary source files', () => {
    const { files, skipped, truncated } = prepareDiff([
      { filename: 'src/app.ts', patch: SIMPLE_PATCH },
    ]);

    expect(files.map((file) => file.filename)).toEqual(['src/app.ts']);
    expect(skipped).toEqual([]);
    expect(truncated).toBe(false);
  });

  it.each(['package-lock.json', 'apps/web/pnpm-lock.yaml', 'Cargo.lock', 'yarn.lock', 'go.sum'])(
    'skips the lockfile %s',
    (filename) => {
      const { files, skipped } = prepareDiff([{ filename, patch: SIMPLE_PATCH }]);

      expect(files).toEqual([]);
      expect(skipped).toEqual([{ filename, reason: 'lockfile' }]);
    },
  );

  it.each([
    'dist/index.js',
    'packages/ui/build/main.js',
    'public/bundle.min.js',
    'src/api.pb.go',
    'src/__snapshots__/app.test.ts.snap',
    'node_modules/left-pad/index.js',
  ])('skips the generated file %s', (filename) => {
    const { skipped } = prepareDiff([{ filename, patch: SIMPLE_PATCH }]);

    expect(skipped).toEqual([{ filename, reason: 'generated' }]);
  });

  it('does not treat a source folder that merely resembles a build folder as generated', () => {
    const { files } = prepareDiff([{ filename: 'src/rebuild/index.ts', patch: SIMPLE_PATCH }]);

    expect(files).toHaveLength(1);
  });

  it('skips files that GitHub provides no text diff for', () => {
    const { skipped } = prepareDiff([{ filename: 'logo.png' }, { filename: 'big.ts', patch: '' }]);

    expect(skipped).toEqual([
      { filename: 'logo.png', reason: 'no_diff' },
      { filename: 'big.ts', reason: 'no_diff' },
    ]);
  });

  it('cuts a single oversized file and reports the truncation', () => {
    const { files, truncated } = prepareDiff([
      { filename: 'src/huge.ts', patch: patchOfSize(90_000) },
    ]);

    const keptChars = files[0]?.lines.reduce((sum, line) => sum + line.text.length + 1, 0) ?? 0;
    expect(truncated).toBe(true);
    expect(keptChars).toBeLessThanOrEqual(60_000);
    expect(keptChars).toBeGreaterThan(50_000);
  });

  it('stops adding files once the total limit is reached', () => {
    const many = Array.from({ length: 10 }, (_, i) => ({
      filename: `src/file${i}.ts`,
      patch: patchOfSize(55_000),
    }));

    const { files, skipped, truncated } = prepareDiff(many);

    const totalChars = files.reduce(
      (sum, file) => sum + file.lines.reduce((s, line) => s + line.text.length + 1, 0),
      0,
    );
    expect(truncated).toBe(true);
    expect(totalChars).toBeLessThanOrEqual(300_000);
    expect(skipped.length).toBeGreaterThan(0);
    expect(skipped.every((file) => file.reason === 'size_limit')).toBe(true);
    expect(files.every((file) => file.lines.length > 0)).toBe(true);
  });
});

describe('renderDiff', () => {
  it('labels each file and prefixes lines with their new-file number', () => {
    const { files } = prepareDiff([{ filename: 'src/app.ts', patch: SIMPLE_PATCH }]);

    expect(renderDiff(files)).toBe(
      [
        '=== FILE: src/app.ts ===',
        '\t@@ -10,3 +10,4 @@ function a() {',
        '10\t const a = 1;',
        '\t-const b = 2;',
        '11\t+const b = 3;',
        '12\t+const c = 4;',
        '13\t return a;',
      ].join('\n'),
    );
  });

  it('separates files with a blank line', () => {
    const { files } = prepareDiff([
      { filename: 'a.ts', patch: '@@ -1 +1 @@\n+a' },
      { filename: 'b.ts', patch: '@@ -1 +1 @@\n+b' },
    ]);

    expect(renderDiff(files)).toContain('1\t+a\n\n=== FILE: b.ts ===');
  });
});
