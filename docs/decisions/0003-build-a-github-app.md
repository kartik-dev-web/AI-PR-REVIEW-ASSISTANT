# 0003. Build a GitHub App, not a token or an OAuth app

Status: accepted

## Context

The service must receive pull request events from many repositories, read their
diffs, post a comment on them, and let people sign in to see the results for
their own repositories only.

## Decision

It is a GitHub App.

- The webhook and its secret are configured once, on the App, instead of on
  every repository.
- The worker authenticates as the App's installation with a short-lived token
  made from the App's private key. The only repository permission is Pull
  requests: read and write, which covers reading the files and posting a comment.
- A person installs the App on the repositories they choose. That install list
  is also the access rule for the dashboard: after signing in, a user sees the
  repositories where the App is installed and that they can access.
- The same App provides the OAuth login, so there is one thing to register.
- Comments appear as the App's bot account, and the summary comment carries a
  marker, so the worker finds its own comment and updates it instead of adding a
  new one on each push.

## Consequences

- Permissions are the minimum needed and are granted per installation.
- Installing and uninstalling is something a user does in GitHub, and rate limits
  apply per installation.
- Setup is heavier: registering the App, protecting a private key, and keeping
  two kinds of credential (the key for the worker, the client secret for login).
  Local development needs a tunnel such as smee.io so GitHub can reach the
  machine.

## Alternatives considered

- **A personal access token.** Acts as one person, has broad scope, and cannot
  receive webhooks by itself.
- **An OAuth app.** Needs the broad `repo` scope, has no bot identity, and needs
  a webhook added to each repository.
- **A GitHub Actions workflow.** Simple, but it runs per repository with its own
  secrets and gives no shared dashboard.
