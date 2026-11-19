'use client';

// One review in the list: the essentials at a glance, where it is in the
// pipeline while it is still moving, failures called out, and the full details
// one click away.
import { useId, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { cssVars } from '@/lib/css';
import { formatScore, isRetrying, plural, shortSha } from '@/lib/format';
import { describeProgress, isInFlight } from '@/lib/pipeline';
import type { ReviewItem, Risk } from '@/lib/types';
import { RiskBadge, StatusBadge } from './Badges';
import { StageStrip } from './pipeline/StageStrip';
import { ReviewDetails } from './ReviewDetails';
import styles from './ReviewRow.module.css';
import { TimeAgo } from './TimeAgo';

interface Props {
  item: ReviewItem;
  onRetry: (item: ReviewItem) => Promise<void>;
  // Where the row falls in the list's entrance; later rows rise a moment later.
  order?: number;
}

const RISK_RIBBONS: Record<Risk, string> = {
  low: styles.ribbonLow ?? '',
  medium: styles.ribbonMedium ?? '',
  high: styles.ribbonHigh ?? '',
};

// The coloured edge of a row says the most important thing about it at a
// glance: stopped, being worked on, or how risky the finished change is.
function ribbonClass(item: ReviewItem): string {
  if (item.status === 'failed') return RISK_RIBBONS.high;
  if (item.status === 'processing') return styles.ribbonWorking ?? '';
  return item.risk ? RISK_RIBBONS[item.risk] : '';
}

export function ReviewRow({ item, onRetry, order = 0 }: Props) {
  const [expanded, setExpanded] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [retryError, setRetryError] = useState<string | null>(null);
  const detailsId = useId();

  async function retry(): Promise<void> {
    setRetrying(true);
    setRetryError(null);
    try {
      await onRetry(item);
    } catch (err) {
      setRetryError(errorMessage(err));
    } finally {
      setRetrying(false);
    }
  }

  const failed = item.status === 'failed';
  const waitingToRetry = isRetrying(item);
  // Where a review is in the pipeline matters while it is moving, and where it
  // stopped matters when it failed. Once it is done the result says it all.
  const showProgress = isInFlight(item) || failed;
  // Until a review has a result there is no risk, score or issue count. On a
  // wide screen their cells stay (as dashes) to keep the columns aligned; on a
  // narrow one they would only be a row of dashes, so they are hidden.
  const hasResult = item.score !== null;

  return (
    <li className={`${styles.row} ${ribbonClass(item)} reveal`} style={cssVars({ '--i': order })}>
      <div className={styles.summary}>
        <div className={styles.title}>
          <h3 className={styles.heading}>
            <a href={item.prUrl} target="_blank" rel="noreferrer">
              {item.prTitle}
              <span className="sr-only"> (opens on GitHub)</span>
            </a>
          </h3>
          <p className={styles.meta}>
            {item.repoFullName} #{item.prNumber} by {item.prAuthor} &middot;{' '}
            <code>{shortSha(item.headSha)}</code>
            {item.prState === 'closed' && ' · PR closed'}
          </p>
          {showProgress && (
            <div className={styles.progress}>
              <StageStrip item={item} />
              <span>{describeProgress(item)}</span>
            </div>
          )}
        </div>

        <div className={styles.facts}>
          <span className={styles.factStatus}>
            <StatusBadge item={item} />
          </span>
          <span className={`${styles.factRisk} ${hasResult ? '' : styles.noResult}`}>
            <RiskBadge risk={item.risk} />
          </span>
          <span
            className={`${styles.score} ${styles.factScore} ${hasResult ? '' : styles.noResult}`}
          >
            {item.score === null ? (
              '—'
            ) : (
              <>
                {formatScore(item.score)}
                <small>/100</small>
              </>
            )}
          </span>
          {/* A review with no result has not found "0 issues"; it has found nothing yet. */}
          <span className={`${styles.factIssues} ${hasResult ? '' : styles.noResult}`}>
            {item.score === null ? '—' : plural(item.issueCount, 'issue')}
          </span>
          <span className={styles.factTime}>
            <TimeAgo iso={item.completedAt ?? item.createdAt} />
          </span>
        </div>

        <button
          type="button"
          className={`btn btn-small ${styles.toggle}`}
          aria-expanded={expanded}
          aria-controls={detailsId}
          onClick={() => {
            setExpanded((open) => !open);
          }}
        >
          {expanded ? 'Hide details' : 'Details'}
        </button>
      </div>

      {failed && (
        <div className={styles.notice} role="alert">
          <span className={styles.noticeText}>
            <strong>Failed after {plural(item.attempts, 'attempt')}.</strong> {item.error}
          </span>
          <button
            type="button"
            className="btn btn-small"
            disabled={retrying}
            onClick={() => {
              void retry();
            }}
          >
            {retrying ? 'Retrying…' : 'Retry review'}
          </button>
          {retryError && <span className={styles.retryError}>Could not retry: {retryError}</span>}
        </div>
      )}
      {waitingToRetry && (
        <div className={`${styles.notice} ${styles.noticeRetry}`}>
          <span className={styles.noticeText}>
            <strong>Attempt {item.attempts} failed.</strong> Trying again shortly. {item.error}
          </span>
        </div>
      )}

      {expanded && <ReviewDetails item={item} id={detailsId} />}
    </li>
  );
}
