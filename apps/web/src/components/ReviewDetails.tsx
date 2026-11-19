'use client';

// What a review found: the summary, every issue, and how the review was done.
// Loaded only when a row is opened.
import { api } from '@/lib/api';
import { plural, shortSha } from '@/lib/format';
import type { ReviewDetail, ReviewItem, Risk } from '@/lib/types';
import { useResource } from '@/lib/use-resource';
import { SeverityBadge } from './Badges';
import styles from './ReviewDetails.module.css';

const SEVERITY_EDGES: Record<Risk, string> = {
  low: styles.sevLow ?? '',
  medium: styles.sevMedium ?? '',
  high: styles.sevHigh ?? '',
};

function Content({ detail }: { detail: ReviewDetail }) {
  const finished = detail.status === 'completed';
  return (
    <>
      {detail.summary && <p className={styles.summary}>{detail.summary}</p>}

      {detail.status === 'processing' && (
        <p className={styles.muted}>The review is running. Results appear here when it finishes.</p>
      )}
      {detail.status === 'queued' && (
        <p className={styles.muted}>Waiting for its turn. Results appear here when it finishes.</p>
      )}
      {detail.skipReason && <p className={styles.muted}>Skipped: {detail.skipReason}.</p>}

      {detail.redactedSecrets.length > 0 && (
        <div className={styles.warning} role="note">
          <strong>Possible secrets were found and hidden before the code was analysed:</strong>{' '}
          {detail.redactedSecrets
            .map(
              (secret) => `${secret.kind} in ${secret.file}${secret.line ? `:${secret.line}` : ''}`,
            )
            .join(', ')}
          . Treat them as exposed and rotate them; they remain in the commit history.
        </div>
      )}

      {detail.issues.length > 0 && (
        <section aria-label="Issues">
          <h4 className={styles.heading}>{plural(detail.issues.length, 'issue')}</h4>
          <ol className={styles.issues}>
            {detail.issues.map((issue, index) => (
              <li
                key={`${issue.file}:${issue.line}:${index}`}
                className={`${styles.issue} ${SEVERITY_EDGES[issue.severity]}`}
              >
                <div className={styles.issueHead}>
                  <SeverityBadge severity={issue.severity} />
                  <span className={styles.category}>{issue.category}</span>
                  <code className={styles.location}>
                    {issue.file}:{issue.line}
                  </code>
                </div>
                <p>{issue.comment}</p>
                {issue.suggestion && (
                  <p className={styles.suggestion}>
                    <strong>Suggestion:</strong> {issue.suggestion}
                  </p>
                )}
              </li>
            ))}
          </ol>
        </section>
      )}
      {finished && detail.issues.length === 0 && (
        <p className={styles.muted}>No issues were found.</p>
      )}

      {detail.skippedFiles.length > 0 && (
        <details className={styles.notes}>
          <summary>
            {plural(detail.skippedFiles.length, 'file')} left out (lockfiles, generated code, or no
            text diff)
          </summary>
          <ul>
            {detail.skippedFiles.map((file) => (
              <li key={file.filename}>
                <code>{file.filename}</code>
              </li>
            ))}
          </ul>
        </details>
      )}
      {detail.diffTruncated && (
        <p className={styles.muted}>
          The change was too large to review in full, so part of it was not analysed.
        </p>
      )}

      <dl className={styles.meta}>
        <div>
          <dt>Commit</dt>
          <dd>
            <code>{shortSha(detail.headSha)}</code>
          </dd>
        </div>
        {detail.model && (
          <div>
            <dt>Model</dt>
            <dd>{detail.model}</dd>
          </div>
        )}
        {detail.filesReviewed !== null && (
          <div>
            <dt>Files reviewed</dt>
            <dd>{detail.filesReviewed}</dd>
          </div>
        )}
        {detail.inputTokens !== null && detail.outputTokens !== null && (
          <div>
            <dt>Tokens in / out</dt>
            <dd>
              {detail.inputTokens.toLocaleString('en')} / {detail.outputTokens.toLocaleString('en')}
            </dd>
          </div>
        )}
        <div>
          <dt>Attempts</dt>
          <dd>{detail.attempts}</dd>
        </div>
      </dl>
    </>
  );
}

export function ReviewDetails({ item, id }: { item: ReviewItem; id: string }) {
  // The details are reloaded quietly when the review changes underneath them,
  // for example when a running review completes.
  const version = `${item.status}|${item.completedAt ?? ''}|${item.attempts}`;
  const detail = useResource(`detail:${item.id}`, (signal) => api.review(item.id, signal), version);

  return (
    <div
      className={styles.details}
      id={id}
      role="region"
      aria-label={`Details for ${item.prTitle}`}
    >
      {detail.loading && <p className={styles.muted}>Loading details…</p>}
      {detail.error && !detail.data && (
        <p role="alert">Could not load the details: {detail.error}</p>
      )}
      {detail.data && <Content detail={detail.data} />}
    </div>
  );
}
