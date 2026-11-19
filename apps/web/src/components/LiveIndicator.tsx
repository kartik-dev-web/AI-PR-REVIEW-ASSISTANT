// Shows whether the live update connection is working, so a quiet dashboard is
// not mistaken for a broken one.
import type { LiveState } from '@/lib/use-live-reviews';
import styles from './LiveIndicator.module.css';

const LABELS: Record<LiveState, string> = {
  connecting: 'Connecting',
  live: 'Live',
  reconnecting: 'Reconnecting',
};

const TITLES: Record<LiveState, string> = {
  connecting: 'Connecting to live updates',
  live: 'New results appear here as soon as they are ready',
  reconnecting: 'Connection lost, trying again',
};

export function LiveIndicator({ state }: { state: LiveState }) {
  return (
    <span className={`${styles.pill} ${styles[state]}`} role="status" title={TITLES[state]}>
      <span className={styles.dot} aria-hidden="true" />
      {LABELS[state]}
      <span className="sr-only"> updates</span>
    </span>
  );
}
