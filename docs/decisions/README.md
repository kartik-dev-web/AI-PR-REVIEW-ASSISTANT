# Architecture decision records

Short notes on why the project is built the way it is. Each one states the
situation, what was decided, and what it costs, so a later change can start from
the reasons instead of guessing them.

| Record                                                             | Decision                                               |
| ------------------------------------------------------------------ | ------------------------------------------------------ |
| [0001](0001-queue-reviews-with-bullmq.md)                          | Queue reviews with BullMQ                              |
| [0002](0002-store-reviews-in-mongodb.md)                           | Store reviews in MongoDB                               |
| [0003](0003-build-a-github-app.md)                                 | Build a GitHub App, not a token or an OAuth app        |
| [0004](0004-call-the-model-through-an-openai-compatible-client.md) | Call the model through an OpenAI-compatible client     |
| [0005](0005-push-live-updates-with-server-sent-events.md)          | Push live updates with server-sent events              |
| [0006](0006-proxy-the-api-and-keep-sessions-in-redis.md)           | Proxy the API through the dashboard, sessions in Redis |

To record a new decision, add the next number, keep it to a page, and change the
status of an older record to "superseded by NNNN" instead of editing its history.
