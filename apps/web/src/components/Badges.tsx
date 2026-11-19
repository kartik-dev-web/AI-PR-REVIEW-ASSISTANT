// Small coloured labels for a review's status, risk, and an issue's severity.
import { isRetrying, statusLabel } from '@/lib/format';
import type { ReviewItem, Risk } from '@/lib/types';
import styles from './Badges.module.css';

type StatusFields = Pick<ReviewItem, 'status' | 'attempts' | 'error'>;

export function StatusBadge({ item }: { item: StatusFields }) {
  const tone = isRetrying(item) ? 'retrying' : item.status;
  return (
    <span className={`${styles.badge} ${styles[tone]}`}>
      {item.status === 'processing' && <span className={styles.pulse} aria-hidden="true" />}
      {statusLabel(item)}
    </span>
  );
}

// A review without a result yet has no risk to show; a dash keeps the column
// quiet while the screen-reader text says what is missing.
export function RiskBadge({ risk }: { risk: Risk | null }) {
  if (risk === null) {
    return (
      <span className={styles.empty}>
        <span aria-hidden="true">{'—'}</span>
        <span className="sr-only">No risk rating yet</span>
      </span>
    );
  }
  return <span className={`${styles.badge} ${styles[risk]}`}>{risk} risk</span>;
}

export function SeverityBadge({ severity }: { severity: Risk }) {
  return <span className={`${styles.badge} ${styles[severity]}`}>{severity}</span>;
}
