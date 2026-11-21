# AI PR Review Assistant

[![CI](https://github.com/kartik-dev-web/AI-PR-REVIEW-ASSISTANT/actions/workflows/ci.yml/badge.svg)](https://github.com/kartik-dev-web/AI-PR-REVIEW-ASSISTANT/actions/workflows/ci.yml)

A GitHub App that reviews pull requests with a language model and shows the
results in a live dashboard. Install it on a repository, open a pull request,
and a few seconds later a single summary comment appears on it, with a risk
level, a score and the problems it found. The dashboard follows each review
through the pipeline while it runs.

![The signed-in dashboard: live pipeline and summary figures](docs/images/dashboard.png)

## The problem

Review is slow and uneven. The first look at a pull request is usually
mechanical: obvious bugs, a missing authorization check, a credential someone
committed. A model can do that first pass the moment a pull request is opened,
so a person starts from a summary instead of a blank diff.

Doing this well takes more than sending a diff to a model:

- The diff has to be cleaned first. Lockfiles and generated code are noise, and
  secrets must never leave your systems, so they are redacted before the model
  sees anything.
- The model's answer is untrusted text. It is validated against a schema before
  anything is stored or posted.
- A pull request gets one summary comment that is updated on each push, not a
  new comment per commit.
- Model calls fail: rate limits, outages, malformed answers. Failures have to be
  retried, and the ones that stay failed have to be visible.

## How it works

```mermaid
flowchart LR
    GH[GitHub]
    Browser[Browser]
    LLM["Gemini API"]

    subgraph Servers["Your servers"]
        Web["Dashboard<br/>Next.js"]
        API["API<br/>Express"]
        Worker["Review worker<br/>BullMQ"]
        Redis[("Redis<br/>queue, sessions, live events")]
        Mongo[("MongoDB<br/>reviews, users")]
    end

    GH -- "pull_request webhook" --> API
    API -- "save review" --> Mongo
    API -- "enqueue job" --> Redis
    Redis -- "job" --> Worker
    Worker -- "fetch diff, post comment" --> GH
    Worker -- "redacted diff" --> LLM
    Worker -- "result, stage" --> Mongo
    Worker -- "status event" --> Redis
    Redis -- "pub/sub" --> API
    Browser --> Web
    Web -- "/api proxy" --> API
    API -- "server-sent events" --> Web
```

1. GitHub sends a `pull_request` webhook when a pull request is opened, gets a
   new commit, is reopened, or is marked ready for review. Drafts are ignored.
2. The API checks the HMAC signature, records the delivery ID so a redelivery is
   ignored, saves a review as `queued` (one per repository, pull request and
   commit), adds a job to the queue and answers immediately.
3. The worker takes the job and moves through four stages, each reported as it
   starts: fetching the changed files from GitHub, filtering them and redacting
   secrets, asking the model for a structured review, and posting or updating the
   summary comment. The answer is validated with zod before it is saved.
4. Each stage change is published on Redis. The API relays it to every dashboard
   that is allowed to see that repository, over server-sent events.
5. A failing job is retried three times with exponential backoff. After that it
   stays `failed` on the dashboard with its error, and can be retried from there.

The reasoning behind the main choices is in [docs/decisions](docs/decisions).

## Quick start

About ten minutes, most of it creating the GitHub App. You need Node.js 24,
Docker, a GitHub account and a Google account (for a free Gemini API key).

```bash
git clone <this repository> && cd ai-pr-review-assistant
npm install
cp .env.example .env
docker compose up -d      # Redis and MongoDB
```

**1. Create a GitHub App** at https://github.com/settings/apps/new with these
settings and leave the rest at their defaults:

| Setting                                                | Value                                                                                      |
| ------------------------------------------------------ | ------------------------------------------------------------------------------------------ |
| Homepage URL                                           | `http://localhost:3000`                                                                    |
| Callback URL                                           | `http://localhost:3000/api/auth/github/callback`                                           |
| Request user authorization (OAuth) during installation | off                                                                                        |
| Webhook URL                                            | a channel from https://smee.io (see step 3)                                                |
| Webhook secret                                         | any random string of at least 16 characters; put the same value in `GITHUB_WEBHOOK_SECRET` |
| Repository permissions                                 | Pull requests: Read and write (Metadata: Read-only is added for you)                       |
| Subscribe to events                                    | Pull request                                                                               |

On the App's page, note the **App ID** and **Client ID**, generate a **client
secret**, and generate a **private key** (a `.pem` file; keep it outside the
repository). Fill `GITHUB_APP_ID`, `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET`,
`GITHUB_WEBHOOK_SECRET` and `GITHUB_APP_PRIVATE_KEY_PATH` in `.env`.

**2. Get a Gemini key** at https://aistudio.google.com/apikey and set
`LLM_API_KEY`. Do not enable billing; the free tier is enough to try this.
Set `LLM_MODEL` to a current Flash model from the list in AI Studio.

**3. Forward webhooks to your machine.** GitHub cannot reach `localhost`, so
use the smee.io channel as the App's webhook URL and forward it:

```bash
npx smee-client --url https://smee.io/<your-channel> --target http://localhost:4000/webhooks/github
```

**4. Start everything and try it.**

```bash
npm run dev               # API, worker and dashboard
```

Install the App on a test repository (App settings, Install App), open a pull
request there, then open http://localhost:3000 and sign in with GitHub.

## Configuration

Variables are validated with zod when a process starts, which refuses to run on
a missing or invalid value and names every problem at once. `.env.example`
explains each one. The API and the worker share one schema, so both need all of
the required variables, even those only one of them uses.

| Variable                      | Required | Default                                                    | What it is                                                                                                   |
| ----------------------------- | -------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------ |
| `NODE_ENV`                    | no       | `development`                                              | `development`, `test` or `production`. Production logs JSON; development logs pretty text.                   |
| `PORT`                        | no       | `4000`                                                     | Port the API listens on.                                                                                     |
| `LOG_LEVEL`                   | no       | `info`                                                     | pino level, from `fatal` to `trace`, or `silent`.                                                            |
| `MONGODB_URI`                 | yes      |                                                            | MongoDB connection string (`mongodb://` or `mongodb+srv://`).                                                |
| `REDIS_URL`                   | yes      |                                                            | Redis connection string. Redis must not evict keys (`noeviction`), or queued jobs can vanish.                |
| `GITHUB_WEBHOOK_SECRET`       | yes      |                                                            | Secret set on the GitHub App; at least 16 characters.                                                        |
| `GITHUB_APP_ID`               | yes      |                                                            | Numeric App ID.                                                                                              |
| `GITHUB_APP_PRIVATE_KEY_PATH` | yes      |                                                            | Path to the App's `.pem` file. Only the worker reads it.                                                     |
| `GITHUB_CLIENT_ID`            | yes      |                                                            | The App's OAuth client ID, for dashboard login.                                                              |
| `GITHUB_CLIENT_SECRET`        | yes      |                                                            | The App's OAuth client secret.                                                                               |
| `WEB_URL`                     | no       | `http://localhost:3000`                                    | Where the dashboard is served. Login returns here; the callback URL is `<WEB_URL>/api/auth/github/callback`. |
| `TRUST_PROXY_HOPS`            | no       | `1`                                                        | Reverse proxies in front of the API (0 to 5), so rate limits see the real client address.                    |
| `LLM_API_KEY`                 | yes      |                                                            | API key for the model provider.                                                                              |
| `LLM_MODEL`                   | yes      |                                                            | Model name. No default, because Google renames and retires models often.                                     |
| `LLM_BASE_URL`                | no       | `https://generativelanguage.googleapis.com/v1beta/openai/` | Any OpenAI-compatible chat completions endpoint works.                                                       |
| `REVIEW_RETRY_BACKOFF_MS`     | no       | `5000`                                                     | Delay before the first retry of a failed review; it doubles each time.                                       |
| `API_URL`                     | no       | `http://localhost:4000`                                    | Dashboard only. Where `/api/*` is forwarded. Read at build time; see Deployment.                             |

## The dashboard

Open http://localhost:3000 and sign in with GitHub. You see the repositories
where the GitHub App is installed and that you can access, and nothing else.

![The sign-in page](docs/images/landing.png)

![Score over time and the list of reviews](docs/images/review-detail.png)

- **Live pipeline**: the review being worked on is drawn moving through the six
  steps a pull request takes (webhook, queue, diff, redact, model, comment),
  with the time it has spent in the current one. The worker reports each stage
  as it enters it, so this shows what is really happening, not an animation on
  a timer.
- **Summary**: total reviews, average score, high-risk pull requests and open
  issues, with a link to failed reviews when there are any.
- **Score over time**: one chart per repository.
- **Reviews**: filter by repository, risk, status or text; open a row for the
  summary and every issue; see where a review stopped when it failed, and retry
  it.

Everything updates without a reload. If the connection drops it reconnects with
growing pauses and reloads what it missed. The dashboard bundles its two
typefaces (Fraunces and Martian Mono, both under the SIL Open Font License),
follows the system light or dark setting, and reduces motion when the system
asks for that.

## API reference

JSON over HTTP. The dashboard reaches it at `/api/...` through its own proxy, so
the session cookie (`sid`, HttpOnly, SameSite=Lax) stays on one origin.

| Method and path             | Auth      | Limit per minute | Purpose                                                                                        |
| --------------------------- | --------- | ---------------- | ---------------------------------------------------------------------------------------------- |
| `GET /health`               | none      |                  | Liveness: `{ "status": "ok", "uptimeSeconds": 12 }`.                                           |
| `POST /webhooks/github`     | signature | 300              | GitHub's webhook. Answers `{ "status": "queued" \| "duplicate" \| "ignored" \| "pr_closed" }`. |
| `GET /auth/github/login`    | none      | 30               | Redirects to GitHub to sign in.                                                                |
| `GET /auth/github/callback` | none      | 30               | Finishes sign-in, sets the cookie, redirects to `WEB_URL`.                                     |
| `POST /auth/logout`         | cookie    | 30               | Ends the session. `204`.                                                                       |
| `GET /me`                   | cookie    | 120              | `{ githubId, login, avatarUrl }`.                                                              |
| `GET /repos`                | cookie    | 120              | `{ items: [{ id, fullName }] }`: repositories the user can see.                                |
| `GET /reviews`              | cookie    | 120              | A page of reviews (below).                                                                     |
| `GET /reviews/:id`          | cookie    | 120              | One review with its summary, issues and how it was done.                                       |
| `POST /reviews/:id/retry`   | cookie    | 10               | Queues a failed review again. `202 { "status": "queued" }`, or `409` if it did not fail.       |
| `GET /stats`                | cookie    | 120              | `{ totalReviews, failedReviews, averageScore, highRiskPrs, openIssues }`.                      |
| `GET /stats/score-history`  | cookie    | 120              | `{ items: [{ id, prNumber, headSha, score, risk, createdAt }] }` for one repository.           |
| `GET /events`               | cookie    | 30 opens         | Server-sent events (below).                                                                    |

**`GET /reviews`** takes `repo` (`owner/name`), `risk` (`low`, `medium`,
`high`), `status` (`queued`, `processing`, `completed`, `failed`, `skipped`),
`search` (1 to 100 characters, matched against title, author and repository),
`page` (from 1) and `limit` (1 to 50, default 20). It returns
`{ items, total, page, limit }`. Each item has `id`, `repoFullName`, `prNumber`,
`prTitle`, `prAuthor`, `prUrl`, `prState`, `headSha`, `status`, `attempts`,
`stage`, `stageAt`, `error`, `skipReason`, `risk`, `score`, `issueCount`,
`createdAt` and `completedAt`. `GET /stats` takes `repo`; `GET /stats/score-history`
requires `repo` and takes `limit` (1 to 200, default 100).

**`GET /events`** keeps the connection open and sends a `review` event, whose
data is one review item as above, whenever a review the user may see changes. It
sends `: ping` every 25 seconds, asks the browser to reconnect after 5 seconds,
and allows five open streams per session.

**Errors** are `{ "error": { "code": "...", "message": "..." } }` with `400
VALIDATION_ERROR`, `401 UNAUTHORIZED`, `404 NOT_FOUND`, `409 CONFLICT`, `429
RATE_LIMITED` or `500 INTERNAL_ERROR`. Rate limits are per client address and
apply to every endpoint, including unauthenticated ones.

## Deployment

Three processes run from two images, plus MongoDB and Redis:

| Process | Image                 | Command                                  | Needs                                |
| ------- | --------------------- | ---------------------------------------- | ------------------------------------ |
| API     | `apps/api/Dockerfile` | `node apps/api/dist/server.js` (default) | MongoDB, Redis                       |
| Worker  | `apps/api/Dockerfile` | `node apps/api/dist/worker.js`           | MongoDB, Redis, the private key file |
| Web     | `apps/web/Dockerfile` | `node apps/web/server.js` (default)      | the API's address                    |

Build from the repository root, because both apps are npm workspaces:

```bash
docker build -f apps/api/Dockerfile -t pr-review-api .
docker build -f apps/web/Dockerfile --build-arg API_URL=https://api.example.com -t pr-review-web .
```

**`API_URL` is a build argument.** Next.js bakes the rewrite that forwards
`/api/*` into the build, so changing the address means building the image again.

### On one machine with Docker Compose

This is the route that costs nothing beyond a machine you already have, and the
only one that has been run end to end. On a server:

```bash
cp .env.example .env                       # fill it in, as in the quick start
docker compose --profile app up --build -d
```

That starts MongoDB (with a volume), Redis, the API, the worker and the
dashboard. Secrets come from `.env`; the compose file replaces the database
addresses with the service names. The worker mounts the file named by
`GITHUB_APP_PRIVATE_KEY_PATH` from the host, so use a path Docker can mount
(forward slashes on Windows).

Every port is published on `127.0.0.1` only, because Redis and MongoDB here have
no password. Put a reverse proxy that terminates TLS on the same machine and
expose just two routes: the webhook goes to the API, everything else to the
dashboard, which forwards `/api/*` to the API itself. With Caddy:

```
example.com {
    handle /webhooks/* {
        reverse_proxy 127.0.0.1:4000
    }
    handle {
        reverse_proxy 127.0.0.1:3000
    }
}
```

Then set `WEB_URL=https://example.com` and `TRUST_PROXY_HOPS=2` in `.env`, and
point the GitHub App at the same host: callback URL
`https://example.com/api/auth/github/callback`, webhook URL
`https://example.com/webhooks/github`. The health route is not exposed by this
proxy; check it from the machine with `curl http://127.0.0.1:4000/health`.

### On other hosts

Any host that runs containers will do: three containers (the API and the worker
from one image, the dashboard from the other), a MongoDB and a Redis with
`maxmemory-policy noeviction`. MongoDB Atlas has a free tier. A few things to
know before choosing where:

- **Free web hosting sleeps when idle.** The first webhook after a quiet spell
  can arrive while the API is still waking up, and GitHub gives up after ten
  seconds without retrying.
- **The worker is a separate long-running process**, and many hosts have no free
  plan for those; Render's documentation, for one, lists no free plan for
  background workers. Check what a host charges for it before relying on it.
- **Render** passes a service's environment variables to Docker builds as build
  arguments, so `API_URL` can be set like any other variable there, and it
  mounts secret files at `/etc/secrets/<filename>`, which is where
  `GITHUB_APP_PRIVATE_KEY_PATH` should point for the worker. No blueprint is
  provided, because none has been tried against a real account.

The API handles `SIGTERM` by closing live streams, then the HTTP server, the
queue, Redis and MongoDB. The worker finishes the review in hand first; one that
does not finish is picked up again by BullMQ.

The API handles `SIGTERM` by closing live streams, then the HTTP server, the
queue, Redis and MongoDB. The worker finishes the review in hand first; one that
does not finish is picked up again by BullMQ.

## Evaluating the reviewer

`npm run evaluate` runs the review pipeline on sixteen known pull requests
(eleven with planted defects, five clean) and reports how many of the findings
are valid and how many known problems were found. It needs only the `LLM_*`
settings and spends one request per case, which matters on a free tier. See
[apps/api/evaluation/README.md](apps/api/evaluation/README.md) for how it
scores, the results so far, and how to add a case.

## Project layout

```
apps/
  api/                Express API and BullMQ worker
    src/              routes -> controllers -> services -> repositories
    evaluation/       known pull requests and the script that scores the reviewer
    test/             unit and integration tests
  web/                Next.js dashboard
docs/decisions/       architecture decision records
docker-compose.yml    Redis and MongoDB for development; the `app` profile adds the app
```

The API is layered: routes only wire things together, controllers handle HTTP,
services hold the logic, and repositories are the only code that talks to
MongoDB.

## Development

| Command             | What it does                                  |
| ------------------- | --------------------------------------------- |
| `npm run dev`       | Start the API, the worker and the dashboard   |
| `npm run build`     | Build the API and the dashboard               |
| `npm run lint`      | ESLint across the monorepo                    |
| `npm run typecheck` | TypeScript in every workspace                 |
| `npm test`          | Run all tests (needs `docker compose up -d`)  |
| `npm run test:unit` | Unit tests only, no services needed           |
| `npm run format`    | Format the codebase with Prettier             |
| `npm run evaluate`  | Score the reviewer on the known pull requests |

CI runs formatting, lint, typecheck, the tests against real Redis and MongoDB,
and the build on every pull request, and builds both Docker images. See
[CONTRIBUTING.md](CONTRIBUTING.md) for the workflow.

## Known limitations and trade-offs

- **The free model tier is the bottleneck.** Gemini's free tier allows few
  requests per day (20 per model when this was measured), and the evaluation
  and your own reviews share that allowance. When it runs out, reviews fail at
  once with a message saying when it comes back, and can be retried from the
  dashboard. A paid key or another provider behind `LLM_BASE_URL` removes it.
- **Your code goes to a third party.** Diffs are sent to the model provider
  after secrets are redacted. On Gemini's free tier, Google's terms allow it to
  use submitted content to improve its products; check the current terms before
  pointing this at private repositories.
- **Secret redaction is pattern based.** It recognises well-known token formats
  and explicit `password = "..."` assignments, favouring precision over recall.
  A credential in an unusual format reaches the model.
- **One worker, one job at a time.** This prevents two reviews of the same pull
  request from each creating a comment. Running several workers would need a
  per-pull-request lock first.
- **Large changes are cut.** Files over about 60,000 characters and diffs over
  about 300,000 are truncated, and the model is told. Lockfiles and generated
  code are skipped.
- **One summary comment, no inline comments** and no GitHub Checks status. That
  keeps pull requests quiet but gives less detail at the lines.
- **Model output varies.** Two runs on the same diff can differ. The evaluation
  measures this on a small, synthetic set, not on real codebases.
- **The API and worker need the same variables.** They share one schema, so the
  API must be given the model key even though it never calls the model.
- **Sessions live in Redis for at most eight hours**, with the user's GitHub
  token stored beside them. A compromised Redis exposes those tokens, which is
  why the token is only used to list the user's installations and repositories.
- **`API_URL` is fixed when the dashboard image is built.**
- **No browser-level tests.** The dashboard is tested at component and hook
  level, and by hand in a browser.
- **Deployment has only been run on one machine.** The images and the Compose
  stack have been built and started locally; no cloud host has been tried, so the
  notes on other hosts come from their documentation, not from experience.

## Decisions

Short records of why things are the way they are:

- [0001 Queue reviews with BullMQ](docs/decisions/0001-queue-reviews-with-bullmq.md)
- [0002 Store reviews in MongoDB](docs/decisions/0002-store-reviews-in-mongodb.md)
- [0003 Build a GitHub App, not a token or an OAuth app](docs/decisions/0003-build-a-github-app.md)
- [0004 Call the model through an OpenAI-compatible client](docs/decisions/0004-call-the-model-through-an-openai-compatible-client.md)
- [0005 Push live updates with server-sent events over Redis](docs/decisions/0005-push-live-updates-with-server-sent-events.md)
- [0006 Proxy the API through the dashboard and keep sessions in Redis](docs/decisions/0006-proxy-the-api-and-keep-sessions-in-redis.md)

## License

[MIT](LICENSE)
