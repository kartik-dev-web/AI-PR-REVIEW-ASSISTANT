import { describe, expect, it } from 'vitest';
import { classifyFindings, foundIssueIds, LINE_TOLERANCE } from '../../../evaluation/match.js';
import type { ClassifiedFinding } from '../../../evaluation/types.js';
import { evalCase, finding } from '../../helpers/evaluation.js';

const labels = evalCase();

describe('classifyFindings', () => {
  it('credits a finding on the labelled lines', () => {
    const [result] = classifyFindings(labels, [finding({ line: 10 })]);

    expect(result).toMatchObject({ verdict: 'expected', matchedIssueId: 'unsafe-run' });
  });

  it('credits a finding a line or two off, since models cite the nearest line', () => {
    const verdicts = [8, 9, 12, 13].map(
      (line) => classifyFindings(labels, [finding({ line })])[0]?.verdict,
    );

    expect(LINE_TOLERANCE).toBe(2);
    expect(verdicts).toEqual(['expected', 'expected', 'expected', 'expected']);
  });

  it('does not credit a finding further away than that', () => {
    const [before, after] = classifyFindings(labels, [finding({ line: 7 }), finding({ line: 14 })]);

    expect(before?.verdict).toBe('unconfirmed');
    expect(after?.verdict).toBe('unconfirmed');
  });

  it('does not credit a finding in another file', () => {
    const [result] = classifyFindings(labels, [finding({ file: 'src/other.ts', line: 10 })]);

    expect(result?.verdict).toBe('unconfirmed');
  });

  it('treats ./src/a.ts and src/a.ts as the same file', () => {
    const [result] = classifyFindings(labels, [finding({ file: './src/a.ts' })]);

    expect(result?.verdict).toBe('expected');
  });

  it('can require a category', () => {
    const strict = evalCase({
      issues: [
        {
          id: 'unsafe-run',
          file: 'src/a.ts',
          lines: [10, 11],
          note: 'n',
          categories: ['security'],
        },
      ],
    });

    const [security, style] = classifyFindings(strict, [
      finding({ category: 'security' }),
      finding({ category: 'style' }),
    ]);

    expect(security?.verdict).toBe('expected');
    expect(style?.verdict).toBe('unconfirmed');
  });

  it('does not take a comment about tests or style for a finding about the defect', () => {
    const [tests, style, bug] = classifyFindings(labels, [
      finding({ category: 'testing' }),
      finding({ category: 'style' }),
      finding({ category: 'maintainability' }),
    ]);

    expect(tests?.verdict).toBe('unconfirmed');
    expect(style?.verdict).toBe('unconfirmed');
    expect(bug?.verdict).toBe('expected');
  });

  it('credits a testing finding when the label is about testing', () => {
    const untested = evalCase({
      issues: [
        { id: 'untested', file: 'src/a.ts', lines: [10, 11], note: 'n', categories: ['testing'] },
      ],
    });

    const [result] = classifyFindings(untested, [finding({ category: 'testing' })]);

    expect(result?.verdict).toBe('expected');
  });

  it('credits a finding to the nearer of two labels', () => {
    const two = evalCase({
      issues: [
        { id: 'first', file: 'src/a.ts', lines: [10, 10], note: 'n' },
        { id: 'second', file: 'src/a.ts', lines: [13, 13], note: 'n' },
      ],
    });

    const [result] = classifyFindings(two, [finding({ line: 12 })]);

    expect(result?.matchedIssueId).toBe('second');
  });

  it('counts a finding on an acceptable observation as valid but not as a known issue', () => {
    const withAcceptable = evalCase({
      acceptable: [{ file: 'src/a.ts', lines: [20, 20], note: 'A missing test.' }],
    });

    const [result] = classifyFindings(withAcceptable, [finding({ line: 20 })]);

    expect(result).toMatchObject({ verdict: 'acceptable', matchedIssueId: null });
  });

  describe('accepted categories', () => {
    const lenient = evalCase({ acceptedCategories: ['testing'] });

    it('make a finding in that category valid anywhere in the change', () => {
      const [result] = classifyFindings(lenient, [
        finding({ category: 'testing', file: 'src/other.ts', line: 90 }),
      ]);

      expect(result).toMatchObject({ verdict: 'acceptable', matchedIssueId: null });
    });

    it('do not make a finding in another category valid', () => {
      const [result] = classifyFindings(lenient, [finding({ category: 'performance', line: 90 })]);

      expect(result?.verdict).toBe('unconfirmed');
    });

    it('never count as having found the defect itself', () => {
      const [result] = classifyFindings(lenient, [finding({ category: 'testing', line: 10 })]);

      expect(result).toMatchObject({ verdict: 'acceptable', matchedIssueId: null });
      expect(foundIssueIds([result as ClassifiedFinding])).toEqual([]);
    });
  });

  it('leaves findings in a clean change unconfirmed', () => {
    const clean = evalCase({ issues: [] });

    const [result] = classifyFindings(clean, [finding()]);

    expect(result?.verdict).toBe('unconfirmed');
  });
});

describe('foundIssueIds', () => {
  it('lists each known issue once, however many findings point at it', () => {
    const classified = classifyFindings(labels, [finding({ line: 10 }), finding({ line: 11 })]);

    expect(foundIssueIds(classified)).toEqual(['unsafe-run']);
  });

  it('is empty when nothing matched', () => {
    expect(foundIssueIds(classifyFindings(labels, [finding({ line: 40 })]))).toEqual([]);
  });
});
