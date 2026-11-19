import { describe, expect, it } from 'vitest';
import { scorePoint } from '@/test/fixtures';
import { buildChart, type ChartLayout } from './chart';

// A plot area of 200 x 100, starting at (10, 5).
const LAYOUT: ChartLayout = {
  width: 220,
  height: 135,
  padding: { top: 5, right: 10, bottom: 30, left: 10 },
};

describe('buildChart', () => {
  it('has nothing to draw without data', () => {
    const chart = buildChart([], LAYOUT);

    expect(chart.points).toEqual([]);
    expect(chart.linePath).toBe('');
    expect(chart.areaPath).toBe('');
  });

  it('puts a single point in the middle of the plot', () => {
    const chart = buildChart([scorePoint({ score: 50 })], LAYOUT);

    expect(chart.points[0]).toMatchObject({ x: 110, y: 55 });
    expect(chart.areaPath).toBe('');
  });

  it('keeps the id of each review, so a point survives when others are added', () => {
    const data = [scorePoint(), scorePoint()];

    const chart = buildChart(data, LAYOUT);

    expect(chart.points.map((point) => point.id)).toEqual(data.map((point) => point.id));
  });

  it('spaces several points evenly across the plot', () => {
    const data = [scorePoint(), scorePoint(), scorePoint()];

    const chart = buildChart(data, LAYOUT);

    expect(chart.points.map((point) => point.x)).toEqual([10, 110, 210]);
  });

  it('draws a score of 100 at the top and 0 at the bottom', () => {
    const chart = buildChart([scorePoint({ score: 100 }), scorePoint({ score: 0 })], LAYOUT);

    expect(chart.points.map((point) => point.y)).toEqual([5, 105]);
  });

  it('keeps an out-of-range score inside the plot', () => {
    const chart = buildChart([scorePoint({ score: 150 }), scorePoint({ score: -20 })], LAYOUT);

    expect(chart.points.map((point) => point.y)).toEqual([5, 105]);
  });

  it('builds the line through every point in order', () => {
    const chart = buildChart([scorePoint({ score: 100 }), scorePoint({ score: 0 })], LAYOUT);

    expect(chart.linePath).toBe('M10 5 L210 105');
  });

  it('closes the area under the line down to the baseline', () => {
    const chart = buildChart([scorePoint({ score: 100 }), scorePoint({ score: 0 })], LAYOUT);

    expect(chart.baselineY).toBe(105);
    expect(chart.areaPath).toBe('M10 5 L210 105 L210 105 L10 105 Z');
  });

  it('carries each point’s details for tooltips and colouring', () => {
    const chart = buildChart(
      [scorePoint({ prNumber: 12, risk: 'high', score: 40, createdAt: '2026-02-01T00:00:00Z' })],
      LAYOUT,
    );

    expect(chart.points[0]).toMatchObject({
      prNumber: 12,
      risk: 'high',
      score: 40,
      createdAt: '2026-02-01T00:00:00Z',
    });
  });

  it('marks the scale every 25 points', () => {
    const chart = buildChart([scorePoint()], LAYOUT);

    expect(chart.yTicks).toEqual([
      { value: 0, y: 105 },
      { value: 25, y: 80 },
      { value: 50, y: 55 },
      { value: 75, y: 30 },
      { value: 100, y: 5 },
    ]);
  });
});
