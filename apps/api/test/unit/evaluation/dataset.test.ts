import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { loadCases } from '../../../evaluation/load-cases.js';
import { prepareReview } from '../../../src/services/review-input.service.js';

const DATASET_DIR = fileURLToPath(new URL('../../../evaluation/cases', import.meta.url));

describe('the evaluation dataset', () => {
  // These run on every test run, with no model involved, so a broken label or
  // a leaking secret is caught long before anyone spends quota on a run.
  it('loads, with every label pointing at lines the model is shown', async () => {
    const cases = await loadCases(DATASET_DIR);

    expect(cases.length).toBeGreaterThanOrEqual(10);
  });

  it('has changes with known defects and changes that are clean', async () => {
    const cases = await loadCases(DATASET_DIR);

    expect(cases.some((c) => c.issues.length > 0)).toBe(true);
    expect(cases.some((c) => c.issues.length === 0)).toBe(true);
  });

  it('leaves every case something to review once noise files are filtered', async () => {
    const cases = await loadCases(DATASET_DIR);

    for (const c of cases) {
      const prepared = prepareReview(
        { repoFullName: 'example/service', prTitle: c.title },
        c.files,
      );
      expect(prepared, c.id).not.toBeNull();
    }
  });

  it('never lets a planted secret through to the model', async () => {
    const cases = await loadCases(DATASET_DIR);
    const planted = cases.filter((c) => c.secrets.length > 0);

    expect(planted.length).toBeGreaterThan(0);
    for (const c of planted) {
      const prepared = prepareReview(
        { repoFullName: 'example/service', prTitle: c.title },
        c.files,
      );
      for (const secret of c.secrets) expect(prepared?.input.diffText, c.id).not.toContain(secret);
    }
  });
});
