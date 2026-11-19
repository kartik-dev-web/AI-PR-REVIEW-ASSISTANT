'use client';

// How review scores for one repository have moved over time. Drawn as plain
// SVG: a line chart this simple does not justify a charting library.
import { useId, useMemo, useState } from 'react';
import { api } from '@/lib/api';
import { buildChart, type ChartLayout } from '@/lib/chart';
import { cssVars } from '@/lib/css';
import { formatDateTime, formatShortDate, formatScore } from '@/lib/format';
import type { Repo } from '@/lib/types';
import { useElementWidth } from '@/lib/use-element-width';
import { useResource } from '@/lib/use-resource';
import styles from './ScoreChart.module.css';

const HEIGHT = 220;
const FALLBACK_WIDTH = 640;
const PADDING: ChartLayout['padding'] = { top: 14, right: 18, bottom: 30, left: 38 };
const POINT_RADIUS = 5;

interface Props {
  repos: Repo[];
  // The repository chosen in the list filters, used until one is picked here.
  preferredRepo: string | undefined;
  refreshToken: number;
}

export function ScoreChart({ repos, preferredRepo, refreshToken }: Props) {
  const [picked, setPicked] = useState<string | undefined>(undefined);
  const repo = picked ?? preferredRepo ?? repos[0]?.fullName;
  const titleId = useId();
  // The gradient is referenced by id from the path, so the id has to be one
  // CSS and SVG both accept; React's own ids contain punctuation.
  const gradientId = `${titleId.replace(/\W/g, '')}-area`;
  const [areaRef, width] = useElementWidth(FALLBACK_WIDTH);

  const history = useResource(
    repo ? `history:${repo}` : null,
    (signal) => api.scoreHistory(repo ?? '', signal),
    refreshToken,
  );
  const items = history.data?.items;
  const chart = useMemo(
    () => buildChart(items ?? [], { width, height: HEIGHT, padding: PADDING }),
    [items, width],
  );

  const first = chart.points[0];
  const last = chart.points[chart.points.length - 1];

  return (
    <section className={styles.card} aria-labelledby={titleId}>
      <div className={styles.header}>
        <div>
          <h2 className={styles.title} id={titleId}>
            Score over time
          </h2>
          <p className={styles.subtitle}>
            Each point is one reviewed commit.
            {last && ` Latest: ${formatScore(last.score)}/100.`}
          </p>
        </div>
        {repos.length > 1 ? (
          <select
            className={styles.picker}
            aria-label="Repository for the chart"
            value={repo ?? ''}
            onChange={(event) => {
              setPicked(event.target.value);
            }}
          >
            {repos.map((option) => (
              <option key={option.id} value={option.fullName}>
                {option.fullName}
              </option>
            ))}
          </select>
        ) : (
          repo && <span className={styles.repoName}>{repo}</span>
        )}
      </div>

      <div ref={areaRef} className={styles.area}>
        {!repo && <p className={styles.message}>No repositories to chart yet.</p>}
        {repo && history.loading && <div className={styles.skeleton} aria-label="Loading chart" />}
        {repo && history.error && !items && (
          <p className={styles.message} role="alert">
            Could not load the chart: {history.error}
          </p>
        )}
        {repo && items?.length === 0 && (
          <p className={styles.message}>No completed reviews for {repo} yet.</p>
        )}

        {items && items.length > 0 && first && last && (
          <>
            <svg
              className={styles.svg}
              width={width}
              height={HEIGHT}
              viewBox={`0 0 ${width} ${HEIGHT}`}
              role="img"
              aria-label={`Score for each review of ${repo ?? ''}, from ${formatShortDate(first.createdAt)} to ${formatShortDate(last.createdAt)}. The data is listed in the table below.`}
            >
              {chart.yTicks.map((tick) => (
                <g key={tick.value}>
                  <line
                    className={styles.grid}
                    x1={PADDING.left}
                    x2={width - PADDING.right}
                    y1={tick.y}
                    y2={tick.y}
                  />
                  <text
                    className={styles.tick}
                    x={PADDING.left - 8}
                    y={tick.y}
                    dy="0.32em"
                    textAnchor="end"
                  >
                    {tick.value}
                  </text>
                </g>
              ))}
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop className={styles.areaTop} offset="0" />
                  <stop className={styles.areaBottom} offset="1" />
                </linearGradient>
              </defs>
              {chart.areaPath && (
                <path className={styles.fill} fill={`url(#${gradientId})`} d={chart.areaPath} />
              )}
              {/* A path length of 1 lets the stylesheet draw the line on without
                  knowing how long it is. */}
              <path className={styles.line} pathLength={1} d={chart.linePath} />
              {chart.points.map((point, index) => (
                <circle
                  key={point.id}
                  className={`${styles.point} ${styles[point.risk]}`}
                  style={cssVars({ '--n': index / chart.points.length })}
                  cx={point.x}
                  cy={point.y}
                  r={POINT_RADIUS}
                >
                  <title>
                    {`PR #${point.prNumber}: ${formatScore(point.score)}/100, ${point.risk} risk, ${formatDateTime(point.createdAt)}`}
                  </title>
                </circle>
              ))}
              <text
                className={styles.tick}
                x={first.x}
                y={HEIGHT - 8}
                textAnchor={items.length === 1 ? 'middle' : 'start'}
              >
                {formatShortDate(first.createdAt)}
              </text>
              {items.length > 1 && (
                <text className={styles.tick} x={last.x} y={HEIGHT - 8} textAnchor="end">
                  {formatShortDate(last.createdAt)}
                </text>
              )}
            </svg>

            <div className={styles.legend} aria-hidden="true">
              <span>
                <span className={`${styles.swatch} ${styles.swatchLow}`} />
                Low risk
              </span>
              <span>
                <span className={`${styles.swatch} ${styles.swatchMedium}`} />
                Medium risk
              </span>
              <span>
                <span className={`${styles.swatch} ${styles.swatchHigh}`} />
                High risk
              </span>
            </div>

            <table className="sr-only">
              <caption>Review scores for {repo}</caption>
              <thead>
                <tr>
                  <th>Pull request</th>
                  <th>Reviewed</th>
                  <th>Score</th>
                  <th>Risk</th>
                </tr>
              </thead>
              <tbody>
                {items.map((point) => (
                  <tr key={point.id}>
                    <td>#{point.prNumber}</td>
                    <td>{formatDateTime(point.createdAt)}</td>
                    <td>{formatScore(point.score)}</td>
                    <td>{point.risk}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </>
        )}
      </div>
    </section>
  );
}
