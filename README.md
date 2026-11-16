# AI PR Review Assistant

A GitHub App that reviews pull requests with Claude and shows the results in a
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

The API listens on http://localhost:4000 and the dashboard on
http://localhost:3000.

## Scripts

| Command             | What it does                          |
| ------------------- | ------------------------------------- |
| `npm run dev`       | Start the API and the dashboard       |
| `npm run lint`      | ESLint across the monorepo            |
| `npm run typecheck` | TypeScript in every workspace         |
| `npm test`          | Run all test suites                   |
| `npm run format`    | Format the codebase with Prettier     |
