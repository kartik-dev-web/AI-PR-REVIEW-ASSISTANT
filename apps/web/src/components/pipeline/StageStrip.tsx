// A miniature pipeline for a row of the review list: where the review is, or
// where it stopped, at a glance.
import { describeProgress, STATIONS, stationIndex, stationStates } from '@/lib/pipeline';
import type { ReviewItem } from '@/lib/types';
import styles from './StageStrip.module.css';

type Fields = Pick<ReviewItem, 'status' | 'stage' | 'attempts' | 'error'>;

export function StageStrip({ item }: { item: Fields }) {
  const here = stationIndex(item);
  const label = `${describeProgress(item)}. Step ${here + 1} of ${STATIONS.length}: ${STATIONS[here]?.label ?? ''}.`;

  return (
    <span className={styles.strip} role="img" aria-label={label}>
      {stationStates(item).map((state, index) => (
        <span key={STATIONS[index]?.key ?? index} className={`${styles.tick} ${styles[state]}`} />
      ))}
    </span>
  );
}
