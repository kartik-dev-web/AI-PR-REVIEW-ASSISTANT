import { describe, expect, it } from 'vitest';
import { hunkProblems, splitDiff } from '../../../evaluation/split-diff.js';

const TWO_FILES = `diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -1,2 +1,3 @@
 one
+two
 three
diff --git a/src/b.ts b/src/b.ts
new file mode 100644
index 0000000..3333333
--- /dev/null
+++ b/src/b.ts
@@ -0,0 +1,2 @@
+first
+second
`;

describe('splitDiff', () => {
  it('returns each file with a patch that starts at its first hunk', () => {
    expect(splitDiff(TWO_FILES)).toEqual([
      { filename: 'src/a.ts', patch: '@@ -1,2 +1,3 @@\n one\n+two\n three' },
      { filename: 'src/b.ts', patch: '@@ -0,0 +1,2 @@\n+first\n+second' },
    ]);
  });

  it('names a file by its new path when it was renamed', () => {
    const renamed = [
      'diff --git a/old.ts b/new.ts',
      'similarity index 90%',
      'rename from old.ts',
      'rename to new.ts',
      '@@ -1 +1 @@',
      '-a',
      '+b',
    ].join('\n');

    expect(splitDiff(renamed)).toEqual([{ filename: 'new.ts', patch: '@@ -1 +1 @@\n-a\n+b' }]);
  });

  it('gives a file without hunks, such as a binary one, no patch', () => {
    const binary =
      'diff --git a/logo.png b/logo.png\nBinary files a/logo.png and b/logo.png differ\n';

    expect(splitDiff(binary)).toEqual([{ filename: 'logo.png' }]);
  });

  it('returns nothing for text that is not a diff', () => {
    expect(splitDiff('just some words\n')).toEqual([]);
  });
});

describe('hunkProblems', () => {
  it('accepts hunks whose headers match their lines', () => {
    expect(hunkProblems('@@ -1,2 +1,3 @@\n one\n+two\n three')).toEqual([]);
  });

  it('accepts a header without counts, which means one line', () => {
    expect(hunkProblems('@@ -1 +1 @@\n-a\n+b')).toEqual([]);
  });

  it('ignores the no-newline marker', () => {
    expect(hunkProblems('@@ -1 +1 @@\n-a\n+b\n\\ No newline at end of file')).toEqual([]);
  });

  it('reports a hunk with more new lines than its header says', () => {
    expect(hunkProblems('@@ -1,2 +1,2 @@\n one\n+two\n three')).toEqual([
      'a hunk says it has 2 old and 2 new lines but has 2 and 3',
    ]);
  });

  it('checks every hunk, not only the last', () => {
    const patch = '@@ -1,1 +1,2 @@\n a\n@@ -9,1 +10,2 @@\n b\n+c';

    expect(hunkProblems(patch)).toHaveLength(1);
  });
});
