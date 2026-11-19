// The pipeline drawn as a track of stations. It only draws: the caller decides
// which stations are done, active or failed, and where the token is.
import type { ReactNode } from 'react';
import { cssVars } from '@/lib/css';
import { STATIONS, type StationState } from '@/lib/pipeline';
import { CheckIcon, PullRequestIcon, StationIcon } from './icons';
import styles from './PipelineTrack.module.css';

interface Props {
  states: readonly StationState[];
  // The station the token is at; null hides it.
  position: number | null;
  // Plays the whole journey on a loop by itself, for the sign-in page.
  demo?: boolean;
  // How many reviews wait in the queue.
  queued?: number;
  // Presses the seal on the last station: the review is done.
  stamp?: boolean;
  // A new key makes the token arrive again, once per review.
  tokenKey?: string;
  // Shown under the active station, for example how long it has been there.
  note?: ReactNode;
}

const STATE_WORDS: Record<StationState, string> = {
  done: 'complete',
  active: 'in progress',
  failed: 'failed',
  pending: 'not reached yet',
};

// When the demo token reaches each station within its 12 second loop. Matches
// the travel keyframes in the stylesheet.
const demoArrival = (index: number): string => (1.46 + 1.575 * index).toFixed(2);

export function PipelineTrack({
  states,
  position,
  demo = false,
  queued = 0,
  stamp = false,
  tokenKey = 'token',
  note,
}: Props) {
  const lastIndex = STATIONS.length - 1;

  return (
    <div
      className={`${styles.track} ${demo ? styles.demo : ''}`}
      style={cssVars({ '--count': STATIONS.length, '--pos': position ?? 0 })}
    >
      <div className={styles.rail} aria-hidden="true">
        <span className={styles.railFill} />
      </div>

      {(demo || position !== null) && (
        <span key={tokenKey} className={styles.packet} aria-hidden="true">
          <PullRequestIcon />
        </span>
      )}

      <ol className={styles.stations} aria-label="Pipeline stations">
        {STATIONS.map((station, index) => {
          const state = states[index] ?? 'pending';
          return (
            <li
              key={station.key}
              className={`${styles.station} ${styles[state]}`}
              aria-current={state === 'active' ? 'step' : undefined}
              style={cssVars({ '--t': demoArrival(index) })}
            >
              <span className={styles.node}>
                <StationIcon station={station.key} />
                {state === 'active' && (
                  <>
                    <span className={styles.ripple} aria-hidden="true" />
                    <span className={`${styles.ripple} ${styles.rippleLate}`} aria-hidden="true" />
                  </>
                )}
                {station.key === 'model' && (state === 'active' || demo) && (
                  <span className={styles.orbit} aria-hidden="true">
                    <span className={styles.orbitRing}>
                      <i />
                      <i />
                      <i />
                    </span>
                  </span>
                )}
                {station.key === 'queue' && queued > 0 && (
                  <span className={styles.count}>{queued}</span>
                )}
                {stamp && index === lastIndex && state === 'done' && (
                  <span className={styles.stamp} aria-hidden="true">
                    <CheckIcon />
                  </span>
                )}
              </span>
              <span className={styles.label}>{station.label}</span>
              <span className={styles.detail}>{station.detail}</span>
              {state === 'active' && note ? <span className={styles.note}>{note}</span> : null}
              <span className="sr-only">{STATE_WORDS[state]}</span>
            </li>
          );
        })}
      </ol>
    </div>
  );
}
