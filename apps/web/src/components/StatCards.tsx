// The four headline numbers at the top of the dashboard.
import type { ReactNode } from 'react';
import { formatScore, plural } from '@/lib/format';
import type { Stats } from '@/lib/types';
import { cssVars } from '@/lib/css';
import styles from './StatCards.module.css';

interface Props {
  stats: Stats | undefined;
  loading: boolean;
  error: string | null;
  onShowFailed: () => void;
}

interface CardProps {
  label: string;
  // undefined means "still loading".
  value: string | undefined;
  unit?: string;
  hint: ReactNode;
  alert?: boolean;
  // Where the card falls in the entrance, so the row rises in turn.
  order: number;
}

function Card({ label, value, unit, hint, order, alert = false }: CardProps) {
  return (
    <div
      className={`${styles.card} ${alert ? styles.alertCard : ''} reveal`}
      style={cssVars({ '--i': order })}
    >
      <dt className={styles.label}>{label}</dt>
      <dd className={`${styles.value} ${alert ? styles.alert : ''}`}>
        {value === undefined ? (
          <span className={styles.skeleton} aria-hidden="true" />
        ) : (
          <>
            {value}
            {unit && value !== '—' && <span className={styles.unit}>{unit}</span>}
          </>
        )}
      </dd>
      <dd className={styles.hint}>{hint}</dd>
    </div>
  );
}

export function StatCards({ stats, loading, error, onShowFailed }: Props) {
  if (error && !stats) {
    return (
      <p className={styles.error} role="alert">
        Could not load the summary: {error}
      </p>
    );
  }

  const failed = stats?.failedReviews ?? 0;
  return (
    <dl className={styles.grid} aria-busy={loading} aria-label="Summary">
      <Card
        order={2}
        label="Total reviews"
        value={stats && String(stats.totalReviews)}
        hint={
          failed > 0 ? (
            <button type="button" className={styles.link} onClick={onShowFailed}>
              {plural(failed, 'failed review')}: show
            </button>
          ) : (
            'Completed reviews'
          )
        }
      />
      <Card
        order={3}
        label="Average score"
        value={stats && formatScore(stats.averageScore)}
        unit="/ 100"
        hint="Latest review of each PR"
      />
      <Card
        order={4}
        label="High-risk PRs"
        value={stats && String(stats.highRiskPrs)}
        alert={(stats?.highRiskPrs ?? 0) > 0}
        hint="Open PRs, latest review"
      />
      <Card
        order={5}
        label="Open issues"
        value={stats && String(stats.openIssues)}
        hint="Found in open PRs"
      />
    </dl>
  );
}
