import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { jsonResponse, reviewDetail, reviewItem, stubFetch } from '@/test/fixtures';
import type { ReviewDetail, ReviewItem } from '@/lib/types';
import { ReviewRow } from './ReviewRow';

function renderRow(item: ReviewItem, onRetry = vi.fn(() => Promise.resolve())) {
  render(
    <ul>
      <ReviewRow item={item} onRetry={onRetry} />
    </ul>,
  );
  return { onRetry };
}

// The details are fetched when a row is opened.
function serveDetail(detail: ReviewDetail) {
  return stubFetch((path) => (path === `/reviews/${detail.id}` ? jsonResponse(detail) : undefined));
}

describe('ReviewRow summary', () => {
  it('links the title to the pull request on GitHub', () => {
    const item = reviewItem({
      prTitle: 'Add rate limiting',
      prUrl: 'https://github.com/a/b/pull/9',
    });
    renderRow(item);

    const link = screen.getByRole('link', { name: /Add rate limiting/ });

    expect(link.getAttribute('href')).toBe('https://github.com/a/b/pull/9');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });

  it('shows where the review comes from', () => {
    renderRow(
      reviewItem({
        repoFullName: 'acme/shop',
        prNumber: 42,
        prAuthor: 'maria',
        headSha: 'abcdef1234',
      }),
    );

    expect(screen.getByText(/acme\/shop #42 by maria/)).toBeTruthy();
    expect(screen.getByText('abcdef1')).toBeTruthy();
  });

  it('shows the outcome of a finished review', () => {
    renderRow(reviewItem({ status: 'completed', risk: 'high', score: 38, issueCount: 5 }));

    expect(screen.getByText('Reviewed')).toBeTruthy();
    expect(screen.getByText('high risk')).toBeTruthy();
    expect(screen.getByText('38')).toBeTruthy();
    expect(screen.getByText('5 issues')).toBeTruthy();
  });

  it('does not claim "0 issues" for a review that has no result yet', () => {
    renderRow(
      reviewItem({ status: 'queued', risk: null, score: null, issueCount: 0, attempts: 0 }),
    );

    expect(screen.queryByText('0 issues')).toBeNull();
    expect(screen.getByText('Queued')).toBeTruthy();
  });

  it('says so when the pull request has been closed', () => {
    renderRow(reviewItem({ prState: 'closed' }));

    expect(screen.getByText(/PR closed/)).toBeTruthy();
  });

  it('dates a finished review by when it finished', () => {
    renderRow(
      reviewItem({ createdAt: '2026-01-01T10:00:00Z', completedAt: '2026-01-01T10:05:00Z' }),
    );

    expect(screen.getByRole('time').getAttribute('datetime')).toBe('2026-01-01T10:05:00Z');
  });

  it('dates an unfinished review by when it arrived', () => {
    renderRow(
      reviewItem({ status: 'queued', createdAt: '2026-01-01T10:00:00Z', completedAt: null }),
    );

    expect(screen.getByRole('time').getAttribute('datetime')).toBe('2026-01-01T10:00:00Z');
  });
});

describe('ReviewRow failures', () => {
  const failed = () =>
    reviewItem({
      status: 'failed',
      attempts: 3,
      error: 'LLM request failed (503): overloaded',
      risk: null,
      score: null,
    });

  it('calls a failed review out, with its error and the number of attempts', () => {
    renderRow(failed());

    const alert = screen.getByRole('alert');

    expect(alert.textContent).toContain('Failed after 3 attempts.');
    expect(alert.textContent).toContain('LLM request failed (503): overloaded');
  });

  it('retries a failed review', async () => {
    const item = failed();
    const { onRetry } = renderRow(item);

    await userEvent.click(screen.getByRole('button', { name: 'Retry review' }));

    expect(onRetry).toHaveBeenCalledWith(item);
  });

  it('disables the button while the retry is being sent', async () => {
    let finish!: () => void;
    const onRetry = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    renderRow(failed(), onRetry);

    await userEvent.click(screen.getByRole('button', { name: 'Retry review' }));
    const pending = screen.getByRole<HTMLButtonElement>('button', { name: /Retrying/ });
    expect(pending.disabled).toBe(true);

    finish();
    await waitFor(() => {
      expect(screen.getByRole<HTMLButtonElement>('button', { name: 'Retry review' }).disabled).toBe(
        false,
      );
    });
  });

  it('explains why a retry did not work', async () => {
    renderRow(
      failed(),
      vi.fn(() => Promise.reject(new Error('Only failed reviews can be retried'))),
    );

    await userEvent.click(screen.getByRole('button', { name: 'Retry review' }));

    expect(
      await screen.findByText(/Could not retry: Only failed reviews can be retried/),
    ).toBeTruthy();
  });

  it('shows a review that is waiting for another attempt as retrying, without a retry button', () => {
    renderRow(
      reviewItem({
        status: 'queued',
        attempts: 1,
        error: 'LLM request failed (429): rate limit',
        risk: null,
        score: null,
      }),
    );

    expect(screen.getByText('Retrying')).toBeTruthy();
    expect(screen.getByText(/Attempt 1 failed\./)).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Retry review' })).toBeNull();
  });

  it('shows no failure notice for a healthy review', () => {
    renderRow(reviewItem());

    expect(screen.queryByRole('alert')).toBeNull();
  });
});

describe('ReviewRow pipeline progress', () => {
  it('shows where a review that is being worked on is in the pipeline', () => {
    renderRow(reviewItem({ status: 'processing', stage: 'analyzing', risk: null, score: null }));

    expect(
      screen.getByRole('img', { name: 'The model is reading the diff. Step 5 of 6: Model.' }),
    ).toBeTruthy();
    expect(screen.getByText('The model is reading the diff')).toBeTruthy();
  });

  it('shows that a review is waiting in the queue', () => {
    renderRow(reviewItem({ status: 'queued', attempts: 0, stage: null, risk: null, score: null }));

    expect(screen.getByText('Waiting in the queue')).toBeTruthy();
  });

  it('shows a review that is waiting for another attempt as waiting to try again', () => {
    renderRow(
      reviewItem({
        status: 'queued',
        attempts: 1,
        stage: 'analyzing',
        error: 'rate limit',
        risk: null,
        score: null,
      }),
    );

    expect(screen.getByText('Waiting to try again')).toBeTruthy();
  });

  it('shows the step a failed review stopped at', () => {
    renderRow(
      reviewItem({
        status: 'failed',
        stage: 'redacting',
        attempts: 3,
        error: 'boom',
        risk: null,
        score: null,
      }),
    );

    expect(screen.getByText('Failed at the redact step')).toBeTruthy();
  });

  it('shows no pipeline for a review that is finished', () => {
    renderRow(reviewItem({ status: 'completed' }));

    expect(screen.queryByRole('img')).toBeNull();
  });
});

describe('ReviewRow details', () => {
  it('starts closed and fetches nothing', () => {
    const fetchMock = stubFetch(() => undefined);
    renderRow(reviewItem());

    expect(screen.getByRole('button', { name: 'Details' }).getAttribute('aria-expanded')).toBe(
      'false',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('opens to show the summary and every issue', async () => {
    const detail = reviewDetail();
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText('Adds rate limiting to the login route.')).toBeTruthy();
    expect(screen.getByText('The limiter trusts a spoofable header.')).toBeTruthy();
    expect(screen.getByText('src/auth.ts:42')).toBeTruthy();
    expect(screen.getByText('Key it on the account name.')).toBeTruthy();
    expect(screen.getByText('Name the constant.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Hide details' }).getAttribute('aria-expanded')).toBe(
      'true',
    );
  });

  it('closes again', async () => {
    const detail = reviewDetail();
    serveDetail(detail);
    renderRow(detail);
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    await screen.findByText('Adds rate limiting to the login route.');

    await userEvent.click(screen.getByRole('button', { name: 'Hide details' }));

    expect(screen.queryByText('Adds rate limiting to the login route.')).toBeNull();
  });

  it('shows how the review was done', async () => {
    const detail = reviewDetail({
      model: 'gemini-test',
      inputTokens: 12345,
      outputTokens: 678,
      filesReviewed: 4,
      attempts: 2,
    });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText('gemini-test')).toBeTruthy();
    expect(screen.getByText('12,345 / 678')).toBeTruthy();
    expect(screen.getByText('Files reviewed').nextElementSibling?.textContent).toBe('4');
    expect(screen.getByText('Attempts').nextElementSibling?.textContent).toBe('2');
  });

  it('warns loudly about secrets that were found, without showing them', async () => {
    const detail = reviewDetail({
      redactedSecrets: [{ kind: 'AWS access key', file: 'src/config.ts', line: 12 }],
    });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    const note = await screen.findByRole('note');
    expect(note.textContent).toContain('AWS access key in src/config.ts:12');
    expect(note.textContent).toContain('rotate');
  });

  it('lists the files that were left out, and says when the change was cut short', async () => {
    const detail = reviewDetail({
      skippedFiles: [{ filename: 'package-lock.json', reason: 'lockfile' }],
      diffTruncated: true,
    });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText('package-lock.json')).toBeTruthy();
    expect(screen.getByText(/too large to review in full/)).toBeTruthy();
  });

  it('says so when a finished review found nothing', async () => {
    const detail = reviewDetail({ issues: [], issueCount: 0 });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText('No issues were found.')).toBeTruthy();
  });

  it('explains a review that is still running', async () => {
    const detail = reviewDetail({
      status: 'processing',
      summary: null,
      issues: [],
      risk: null,
      score: null,
      model: null,
      inputTokens: null,
      outputTokens: null,
      filesReviewed: null,
    });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText(/The review is running/)).toBeTruthy();
    expect(screen.queryByText('No issues were found.')).toBeNull();
  });

  it('gives the reason a review was skipped', async () => {
    const detail = reviewDetail({
      status: 'skipped',
      skipReason: 'No reviewable files in this change',
      issues: [],
      summary: null,
    });
    serveDetail(detail);
    renderRow(detail);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect(await screen.findByText(/Skipped: No reviewable files in this change\./)).toBeTruthy();
  });

  it('reports a failure to load the details', async () => {
    const item = reviewItem();
    stubFetch(() => jsonResponse({ error: { message: 'Review not found' } }, 404));
    renderRow(item);

    await userEvent.click(screen.getByRole('button', { name: 'Details' }));

    expect((await screen.findByRole('alert')).textContent).toContain('Review not found');
  });

  it('reloads the details when the review changes while they are open', async () => {
    const detail = reviewDetail({ status: 'processing', summary: null, issues: [] });
    const fetchMock = serveDetail(detail);
    const onRetry = vi.fn(() => Promise.resolve());
    const { rerender } = render(
      <ul>
        <ReviewRow item={detail} onRetry={onRetry} />
      </ul>,
    );
    await userEvent.click(screen.getByRole('button', { name: 'Details' }));
    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(1);
    });

    rerender(
      <ul>
        <ReviewRow
          item={{ ...detail, status: 'completed', completedAt: '2026-01-02T00:00:00Z' }}
          onRetry={onRetry}
        />
      </ul>,
    );

    await waitFor(() => {
      expect(fetchMock).toHaveBeenCalledTimes(2);
    });
  });
});
