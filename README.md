# AI PR Review Assistant

A GitHub App that reviews pull requests with Google Gemini (free tier) and shows the results in a
real-time dashboard.

This project is under active development. Full documentation (architecture,
API reference, deployment) lands with the final phase; the section below is
enough to run what exists today.

## Local development

Requirements: Node.js 24, Docker.

```bash
npm install
cp .env.example .env
docker compose up -d
npm run dev
```

Before the first `npm run dev`, fill in the empty variables in `.env`; the
comments in the file explain each one. `docker compose up -d` starts Redis and
MongoDB. `npm run dev` starts three processes: the API, the review worker, and
the dashboard.

The worker needs a GitHub App (to read pull requests and post comments) and a
free Gemini API key from Google AI Studio; `.env.example` explains both.

The API listens on http://localhost:4000 and the dashboard on
http://localhost:3000. The dashboard forwards `/api/*` to the API, so the login
cookie stays on one origin. If the API runs somewhere else, start the dashboard
with `API_URL` set to its address (it is read in `apps/web/next.config.ts`).

## The dashboard

Open http://localhost:3000 and sign in with GitHub. You see the repositories
where the GitHub App is installed and that you can access, and nothing else.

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

Everything updates without a reload. The API pushes each change over
Server-Sent Events (`GET /events`), only to people who may see that repository,
and the dashboard shows whether the connection is live. If the connection drops
it reconnects with growing pauses and reloads what it missed.

The dashboard bundles its two typefaces (Fraunces and Martian Mono, both under
the SIL Open Font License) and makes no requests to font servers. Colours follow
the system light or dark setting, and motion is reduced when the system asks for
that.

## Evaluating the reviewer

`npm run evaluate` runs the review pipeline on sixteen known pull requests
(eleven with planted defects, five clean) and reports how many of the findings
are valid and how many known problems were found. It needs only the `LLM_*`
settings and spends one request per case, which matters on a free tier. See
[apps/api/evaluation/README.md](apps/api/evaluation/README.md).

## Scripts

| Command             | What it does                                 |
| ------------------- | -------------------------------------------- |
| `npm run dev`       | Start the API, the worker and the dashboard  |
| `npm run build`     | Build the API and the dashboard              |
| `npm run lint`      | ESLint across the monorepo                   |
| `npm run typecheck` | TypeScript in every workspace                |
| `npm test`          | Run all tests (needs `docker compose up -d`) |
| `npm run test:unit` | Unit tests only, no services needed          |
| `npm run format`    | Format the codebase with Prettier            |
