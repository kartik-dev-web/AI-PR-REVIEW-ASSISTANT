# Contributing

## Getting set up

Follow the "Local development" section of the [README](README.md). Running
`npm install` also installs the pre-commit hook.

## Workflow

1. Branch from `main`: `feat/<topic>`, `fix/<topic>`, or `chore/<topic>`.
2. Make small commits, one logical change each.
3. Open a pull request with a description of what changed and why.
4. CI must pass before merging.

## Commit messages

Commits follow [Conventional Commits](https://www.conventionalcommits.org):

```
feat(api): add webhook signature verification
fix(web): keep filters when the list refreshes
chore: bump dependencies
```

Use `feat` for new behaviour, `fix` for bug fixes, and `chore`, `docs`, `test`,
`ci`, or `refactor` for everything else. The scope (`api`, `web`) is optional.

## Checks

The pre-commit hook lints and formats staged files. Before pushing, run the
same checks CI runs:

```bash
npm run format:check
npm run lint
npm run typecheck
npm test
```

CI also builds the two Docker images. If you change a Dockerfile, a workspace's
dependencies or `next.config.ts`, build them yourself first (the commands are
under Deployment in the README); the first build downloads every dependency and
takes several minutes.

## Recording decisions

A change that reverses or adds to a choice recorded in
[docs/decisions](docs/decisions) comes with a new record there. Keep it to a
page: the situation, the decision, what it costs, and what else was considered.

## Changing how reviews are made

The unit tests cannot tell whether a different prompt, diff filter or model
reviews better. Before and after such a change, run `npm run evaluate` and
compare the numbers (see
[apps/api/evaluation/README.md](apps/api/evaluation/README.md)). A free LLM tier
allows few requests a day, so save the report with `--out` and use `--rescore`
to score it again after changing labels or matching rules.

## Code conventions

- TypeScript is strict; do not use `any`.
- The API is layered: routes -> controllers -> services -> repositories.
  Routes only wire things together, controllers handle HTTP, services hold
  business logic, and repositories are the only code that talks to MongoDB.
- Log through the shared pino logger, never `console`.
- Each module starts with a short comment stating its job. Other comments
  explain why, not what.
- New logic comes with tests.
