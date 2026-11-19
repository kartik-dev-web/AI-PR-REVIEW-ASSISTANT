// Geometry for the score chart. Pure, so the drawing code stays thin and the
// maths can be tested without a browser.
import type { Risk, ScorePoint } from './types';

export interface ChartLayout {
  width: number;
  height: number;
  padding: { top: number; right: number; bottom: number; left: number };
}

export interface ChartPoint {
  // Stable across reloads, so a point keeps its element when others are added.
  id: string;
  x: number;
  y: number;
  score: number;
  risk: Risk;
  prNumber: number;
  createdAt: string;
}

export interface Chart {
  points: ChartPoint[];
  linePath: string;
  // Closed shape under the line, for the soft fill. Empty for a single point.
  areaPath: string;
  baselineY: number;
  yTicks: { value: number; y: number }[];
}

const SCORE_MIN = 0;
const SCORE_MAX = 100;
const TICKS = [0, 25, 50, 75, 100];

const round = (value: number): number => Math.round(value * 100) / 100;
const clamp = (value: number): number => Math.min(SCORE_MAX, Math.max(SCORE_MIN, value));

// Reviews are spaced evenly rather than by time: pushes come in bursts, and
// the chart is meant to show whether quality is trending up, not when.
export function buildChart(data: ScorePoint[], layout: ChartLayout): Chart {
  const { width, height, padding } = layout;
  const innerWidth = width - padding.left - padding.right;
  const innerHeight = height - padding.top - padding.bottom;
  const baselineY = padding.top + innerHeight;

  const yFor = (score: number): number =>
    round(padding.top + (1 - (clamp(score) - SCORE_MIN) / (SCORE_MAX - SCORE_MIN)) * innerHeight);
  const xFor = (index: number): number =>
    round(
      data.length === 1
        ? padding.left + innerWidth / 2
        : padding.left + (index * innerWidth) / (data.length - 1),
    );

  const points = data.map((point, index) => ({
    id: point.id,
    x: xFor(index),
    y: yFor(point.score),
    score: point.score,
    risk: point.risk,
    prNumber: point.prNumber,
    createdAt: point.createdAt,
  }));

  const linePath = points.map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x} ${p.y}`).join(' ');
  const first = points[0];
  const last = points[points.length - 1];
  const areaPath =
    first && last && points.length > 1
      ? `${linePath} L${last.x} ${baselineY} L${first.x} ${baselineY} Z`
      : '';

  return {
    points,
    linePath,
    areaPath,
    baselineY,
    yTicks: TICKS.map((value) => ({ value, y: yFor(value) })),
  };
}
