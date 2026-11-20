# 0001. Queue reviews with BullMQ

Status: accepted

## Context

GitHub waits ten seconds for a webhook to be answered. A review takes far longer:
it fetches a diff, calls a language model for up to ninety seconds, and posts a
comment. Both calls fail now and then (rate limits, outages, a malformed answer),
the work must survive a restart, and a review that keeps failing has to stay
visible instead of disappearing.

## Decision

The webhook handler saves the review as `queued`, adds a job to a BullMQ queue
in Redis, and answers at once. A separate worker process takes the jobs.

- The job ID is the review ID, so adding the same review twice is a no-op.
- A job gets three attempts with exponential backoff (5 s, then 10 s by
  default). Errors that cannot succeed on retry, such as a rejected API key or a
  used-up daily quota, are marked permanent and skip the remaining attempts.
- Failed jobs are kept, and the review shows `failed` with its error until
  someone retries it from the dashboard.
- The worker runs one job at a time (see the consequences).

## Consequences

- Retries, backoff, delays and restarts are handled by a maintained library
  instead of code written for this project.
- Redis is needed anyway for sessions and live events, so the queue adds no new
  service. It must be configured with `maxmemory-policy noeviction`, or Redis can
  drop queued jobs under memory pressure.
- One job at a time is deliberate. Two reviews of the same pull request running
  together would each find no existing comment and both create one. It also keeps
  the request rate inside a free-tier model's limits. The price is throughput;
  running several workers would first need a per-pull-request lock.
- The queue and the database can disagree, for example if Redis loses a job. The
  worker writes every failure and retry back to the review, and a retry from the
  dashboard clears any stale job before queueing a new one.

## Alternatives considered

- **Do the work in the webhook handler.** Breaks GitHub's ten second limit.
- **An in-process queue.** Loses work on every restart and gives no view of
  failures.
- **A cloud queue such as SQS.** Adds a vendor and a bill, and is harder to run
  locally.
- **A MongoDB-backed queue.** Works by polling, and retries would be custom code.
