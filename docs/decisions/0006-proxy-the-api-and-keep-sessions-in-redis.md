# 0006. Proxy the API through the dashboard and keep sessions in Redis

Status: accepted

## Context

The dashboard (Next.js) and the API (Express) are separate processes, often on
separate hosts. The browser must be able to sign in with GitHub and then call the
API with that identity. The API needs the person's GitHub token to ask which
installations they can reach, and that token must never reach the browser.

## Decision

- **One origin for the browser.** The dashboard forwards `/api/*` to the API with a
  Next.js rewrite. The browser only ever talks to the dashboard's address, so the
  session cookie is first-party and no CORS configuration exists.
- **Opaque sessions in Redis.** After login the browser holds a random 256-bit ID
  in an HttpOnly, SameSite=Lax cookie. The session itself (GitHub ID, login,
  avatar, and the user's GitHub token) is stored in Redis with an expiry of at
  most eight hours. The list of repositories a person may see is cached on the
  session for five minutes.
- **Decide on the server.** Pages ask the API who is signed in before rendering,
  so a signed-out visitor is redirected instead of seeing the dashboard flash.

## Consequences

- No CORS, no cross-site cookie rules, and nothing sensitive in the browser.
  Ending a session is deleting a key, which JWTs in a cookie could not do.
- The proxy adds a hop, so the API has to be told how many proxies sit in front of
  it (`TRUST_PROXY_HOPS`) or rate limits would see the wrong client address.
- Next.js evaluates the rewrite when it builds, so the API's address is fixed
  into the dashboard image.
- Redis holds users' GitHub tokens. If it were compromised those tokens would be
  exposed, which is the reason for the short lifetime and for using the token
  only to list installations and repositories.

## Alternatives considered

- **A JWT in a cookie.** Cannot be revoked before it expires, and the token's
  contents live in the browser.
- **The API on its own origin with CORS.** Needs cross-site cookies, which
  browsers increasingly block.
- **A Next.js route handler for every API call.** More code that only repeats the
  rewrite.
