import { describe, expect, it } from 'vitest';
import { prepareReview } from '../../src/services/review-input.service.js';

const PR = { repoFullName: 'acme/shop', prTitle: 'Add search' };

const SOURCE_PATCH = ['@@ -1,2 +1,3 @@', ' const a = 1;', '+const b = 2;', ' export { a };'].join(
  '\n',
);

describe('prepareReview', () => {
  it('has nothing to review when every file is filtered out', () => {
    const prepared = prepareReview(PR, [
      { filename: 'package-lock.json', patch: '@@ -1 +1 @@\n+{}' },
      { filename: 'dist/app.min.js', patch: '@@ -1 +1 @@\n+x' },
    ]);

    expect(prepared).toBeNull();
  });

  it('gives the model the title, the repository and the numbered diff', () => {
    const prepared = prepareReview(PR, [{ filename: 'src/a.ts', patch: SOURCE_PATCH }]);

    expect(prepared?.input.repoFullName).toBe('acme/shop');
    expect(prepared?.input.prTitle).toBe('Add search');
    expect(prepared?.input.diffText).toContain('=== FILE: src/a.ts ===');
    expect(prepared?.input.diffText).toContain('2\t+const b = 2;');
    expect(prepared?.filesReviewed).toBe(1);
  });

  it('reports the files it left out, and still reviews the rest', () => {
    const prepared = prepareReview(PR, [
      { filename: 'package-lock.json', patch: '@@ -1 +1 @@\n+{}' },
      { filename: 'src/a.ts', patch: SOURCE_PATCH },
    ]);

    expect(prepared?.skippedFiles).toEqual([{ filename: 'package-lock.json', reason: 'lockfile' }]);
    expect(prepared?.filesReviewed).toBe(1);
  });

  it('removes secrets from the diff and records where they were, not what they were', () => {
    const secret = 'AKIAIOSFODNN7EXAMPLE';
    const patch = ['@@ -1,1 +1,2 @@', ' const a = 1;', `+const key = '${secret}';`].join('\n');

    const prepared = prepareReview(PR, [{ filename: 'src/config.ts', patch }]);

    expect(prepared?.input.diffText).not.toContain(secret);
    expect(prepared?.input.diffText).toContain('[REDACTED:AWS access key]');
    expect(prepared?.redactedSecrets).toEqual([
      { kind: 'AWS access key', file: 'src/config.ts', line: 2 },
    ]);
  });

  it('tells the model when the diff was cut short', () => {
    const huge = ['@@ -1,1 +1,1 @@', ...Array.from({ length: 1_000 }, () => `+${'x'.repeat(98)}`)];

    const prepared = prepareReview(PR, [{ filename: 'src/big.ts', patch: huge.join('\n') }]);

    expect(prepared?.diffTruncated).toBe(true);
    expect(prepared?.input.diffTruncated).toBe(true);
  });
});
