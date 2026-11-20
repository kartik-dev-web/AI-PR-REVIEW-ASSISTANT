# 0004. Call the model through an OpenAI-compatible client

Status: accepted

## Context

The original plan named Anthropic's Claude. That is a paid API, and the project
has to run without billing, so it uses Google's Gemini free tier instead. Model
names change often (Google retires and renames them), providers differ in
features, and most of them offer an OpenAI-style chat completions endpoint.

## Decision

The pipeline depends on a one-method interface, `LlmClient.complete`, which takes
a system prompt and a user prompt and returns text and token counts. One small
client implements it with `fetch` against any OpenAI-compatible endpoint. The key,
the base URL and the model name come from the environment. There is no vendor
SDK.

- The model is asked for JSON, and the reply is checked against a zod schema.
  The request does not use the provider's JSON mode, because providers disagree
  on which modes they support.
- Errors are classified. A rejected key or request is permanent and not retried.
  Rate limits and server errors are retried. A used-up daily quota is permanent
  too, and its message says when it comes back.

## Consequences

- Changing provider or model is a change to `.env`, and tests substitute a fake
  client.
- The project uses only what every provider supports: no tool use, prompt caching
  or provider-specific structured output.
- A reply that is not valid JSON costs a retry. The evaluation shows how often
  that matters in practice.
- The free tier is the real limit. For the model in use, Gemini allowed 20
  requests per day when this was measured, and slow answers (sometimes over a
  minute) make the model's latency part of the design: calls have a timeout, and
  failures are retried and shown.

## Alternatives considered

- **The vendor's SDK.** Richer features, but it ties the code to one provider and
  adds a dependency.
- **Claude, as first planned.** Paid, which the project cannot be.
- **An orchestration framework.** Far more machinery than one request needs.
