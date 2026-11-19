'use client';

// The live pipeline: whichever review is being worked on, drawn moving through
// the stations as the worker reports each stage. When nothing is running it
// waits quietly at the webhook, which is what the service is really doing.
import { formatElapsed, plural } from '@/lib/format';
import {
  describeProgress,
  STATIONS,
  stationIndex,
  type StationState,
  stationStates,
  type PipelineState,
} from '@/lib/pipeline';
import { useSecondClock } from '@/lib/use-clock';
import type { ReviewItem } from '@/lib/types';
import styles from './Pipeline.module.css';
import { PipelineTrack } from './PipelineTrack';

// Waiting for the next pull request: only the first station is awake.
const IDLE_STATES: StationState[] = STATIONS.map((_station, index) =>
  index === 0 ? 'active' : 'pending',
);

function Elapsed({ since }: { since: string }) {
  const now = useSecondClock();
  return <>{formatElapsed((now - Date.parse(since)) / 1000)}</>;
}

function Headline({ item, queued }: { item: ReviewItem | null; queued: number }) {
  if (item) {
    const verb = {
      queued: 'Waiting:',
      processing: 'Reviewing',
      completed: 'Reviewed',
      failed: 'Stopped on',
      skipped: 'Skipped',
    }[item.status];
    return (
      <>
        <em>{verb}</em> {'“'}
        {item.prTitle}
        {'”'}
      </>
    );
  }
  if (queued > 0) return <>{plural(queued, 'pull request')} waiting in line</>;
  return (
    <>
      Listening for <em>pull requests</em>
    </>
  );
}

function summary(item: ReviewItem | null, queued: number): string {
  if (item?.status === 'completed') {
    return `${item.score ?? '—'}/100, ${item.risk ?? 'unrated'} risk, ${plural(item.issueCount, 'issue')} found. The summary is on the pull request.`;
  }
  if (item?.status === 'failed') return `${describeProgress(item)}. ${item.error ?? ''}`.trim();
  if (item) return describeProgress(item);
  if (queued > 0) return 'The next one starts as soon as the worker is free.';
  return 'Open or update a pull request and watch it move through the pipeline.';
}

export function Pipeline({ state }: { state: PipelineState }) {
  const { active, queued, finished } = state;
  // A review that has just finished stays on the track for a few seconds.
  const subject = finished ?? active;

  const states = subject
    ? stationStates(subject)
    : queued > 0
      ? stationStates({ status: 'queued', stage: null })
      : IDLE_STATES;
  const position = subject ? stationIndex(subject) : queued > 0 ? 1 : null;
  const working = active !== null;

  return (
    <section
      className={`${styles.panel} ${working ? styles.working : ''}`}
      aria-label="Live review pipeline"
    >
      <div className={styles.head} aria-live="polite">
        <p className={styles.kicker}>
          <span className={styles.kickerDot} aria-hidden="true" />
          Live pipeline
        </p>
        <h2 className={styles.headline}>
          <Headline item={subject} queued={queued} />
        </h2>
        <p className={styles.sub}>{summary(subject, queued)}</p>
      </div>

      <PipelineTrack
        states={states}
        position={position}
        queued={queued}
        stamp={finished?.status === 'completed'}
        tokenKey={subject?.id ?? 'idle'}
        note={active?.stageAt ? <Elapsed since={active.stageAt} /> : null}
      />

      {subject && (
        <p className={styles.foot}>
          <span>
            {subject.repoFullName} #{subject.prNumber}
          </span>
          <span>
            {subject.attempts > 1 ? `attempt ${subject.attempts}` : 'first attempt'}
            {queued > 0 ? ` · ${queued} waiting` : ''}
          </span>
        </p>
      )}
    </section>
  );
}
