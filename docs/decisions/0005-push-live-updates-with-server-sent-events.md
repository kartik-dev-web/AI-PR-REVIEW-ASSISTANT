# 0005. Push live updates with server-sent events over Redis

Status: accepted

## Context

The dashboard should show a review moving through its stages while it runs.
Updates only travel from the server to the browser. The worker that makes the
changes is a separate process from the API that holds the browsers' connections,
and there may be more than one API instance.

## Decision

Whenever a review changes, its owner publishes the review's current state on a
Redis pub/sub channel. Each API instance subscribes and relays the message to the
browsers connected to it over server-sent events (`GET /events`).

- An event carries the same shape as a row of the review list, so the browser
  patches the row in place.
- Access is checked again for every event, against the repositories the user can
  see, so a stream never carries a review its user may not read.
- The stream sends a heartbeat every 25 seconds, and a session may hold five
  streams.
- The browser's `EventSource` gives up for good if a reconnect is answered with
  an error status, as happens while the API restarts behind the dashboard's
  proxy. The dashboard therefore reconnects itself with growing pauses and
  checks the login first.
- Events sent while a client was disconnected are not replayed. After every
  reconnect the dashboard reloads its data.

## Consequences

- It is plain HTTP, so it passes through the dashboard's proxy and ordinary
  infrastructure.
- It works with a separate worker and with several API instances, because Redis
  is the meeting point.
- Pub/sub is fire and forget. A missed event is repaired by the reload, not
  prevented.
- Each open stream holds a connection and a Redis subscription for as long as the
  page is open, which is what the per-session limit is for.

## Alternatives considered

- **WebSockets.** Two-way messaging is not needed, and they need more care with
  proxies and reconnects.
- **Polling.** Simple, but slow to show a stage change and wasteful when nothing
  is happening.
- **MongoDB change streams.** Tie the dashboard to the database and need a
  replica set.
