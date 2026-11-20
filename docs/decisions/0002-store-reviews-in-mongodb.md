# 0002. Store reviews in MongoDB

Status: accepted

## Context

A review is read and written as one unit: the pull request's details, its status
and pipeline stage, and the analysis (a summary, a list of issues, the model and
token counts, the files that were skipped, the secrets that were redacted). The
dashboard lists and filters reviews, and computes averages and counts over them.
Webhooks can be delivered twice, so creating a review has to be idempotent. The
project brief named MongoDB; this records why it suits the data.

## Decision

Reviews, users and webhook deliveries live in MongoDB, through Mongoose. MongoDB
Atlas's free tier hosts it when deployed.

- The analysis is embedded in the review document.
- A unique index on repository, pull request number and head commit makes
  "create the review for this commit" safe under concurrent deliveries.
- A unique index on the delivery ID, with an expiry, is how duplicate webhooks
  are recognised and how old delivery records clean themselves up.
- The stat cards and the score chart are aggregation queries.

## Consequences

- Reading a review is one query with no joins, and the shape of the analysis can
  grow without a migration. Pipeline stages were added to existing reviews that
  way.
- Idempotency comes from unique indexes, which hold under races, instead of a
  find-then-insert in application code.
- Aggregations are more awkward to write than SQL, and there is no relational
  integrity between collections. Nothing here needs it.
- A document is limited to 16 MB. An analysis holds at most 25 issues, so it is
  nowhere near that.

## Alternatives considered

- **PostgreSQL.** Equally able to do this job, with the analysis in a JSONB
  column. It would have been a fine choice; the relational features just are not
  needed here, and MongoDB was what the brief asked for.
