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
cookie stays on one origin. Until the dashboard UI exists, you can sign in by
opening http://localhost:3000/api/auth/github/login, then look at
`/api/me`, `/api/reviews` and `/api/stats`.

## Scripts

| Command             | What it does                                 |
| ------------------- | -------------------------------------------- |
| `npm run dev`       | Start the API and the dashboard              |
| `npm run lint`      | ESLint across the monorepo                   |
| `npm run typecheck` | TypeScript in every workspace                |
| `npm test`          | Run all tests (needs `docker compose up -d`) |
| `npm run test:unit` | Unit tests only, no services needed          |
| `npm run format`    | Format the codebase with Prettier            |
