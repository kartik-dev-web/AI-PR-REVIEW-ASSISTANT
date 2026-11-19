import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  LlmOutputError,
  LlmQuotaError,
  PermanentReviewError,
} from '../../src/errors/review-errors.js';
import { createOpenAiCompatibleClient } from '../../src/integrations/llm/openai-compatible.js';

const CONFIG = {
  baseUrl: 'https://llm.example.com/v1/',
  apiKey: 'secret-key',
  model: 'test-model',
};
const REQUEST = { system: 'You review code.', user: 'Review this.' };

function stubFetch(body: unknown, status = 200) {
  const fetchMock = vi
    .fn()
    .mockResolvedValue(
      new Response(typeof body === 'string' ? body : JSON.stringify(body), { status }),
    );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('createOpenAiCompatibleClient', () => {
  it('returns the message text, model and token usage', async () => {
    stubFetch({
      model: 'served-model',
      choices: [{ message: { content: '{"ok":true}' } }],
      usage: { prompt_tokens: 120, completion_tokens: 30 },
    });

    const response = await createOpenAiCompatibleClient(CONFIG).complete(REQUEST);

    expect(response).toEqual({
      text: '{"ok":true}',
      model: 'served-model',
      inputTokens: 120,
      outputTokens: 30,
    });
  });

  it('posts to the chat completions endpoint with the key and both messages', async () => {
    const fetchMock = stubFetch({ choices: [{ message: { content: 'x' } }] });

    await createOpenAiCompatibleClient(CONFIG).complete(REQUEST);

    const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://llm.example.com/v1/chat/completions');
    expect((init.headers as Record<string, string>).authorization).toBe('Bearer secret-key');
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: 'test-model',
      messages: [
        { role: 'system', content: 'You review code.' },
        { role: 'user', content: 'Review this.' },
      ],
    });
  });

  it('falls back to the configured model and zero usage when the provider omits them', async () => {
    stubFetch({ choices: [{ message: { content: 'x' } }] });

    const response = await createOpenAiCompatibleClient(CONFIG).complete(REQUEST);

    expect(response).toMatchObject({ model: 'test-model', inputTokens: 0, outputTokens: 0 });
  });

  it('treats a rejected key as permanent so the job is not retried', async () => {
    stubFetch('invalid api key', 401);

    await expect(createOpenAiCompatibleClient(CONFIG).complete(REQUEST)).rejects.toBeInstanceOf(
      PermanentReviewError,
    );
  });

  it.each([429, 500, 503])('treats HTTP %i as temporary', async (status) => {
    stubFetch('try later', status);

    const failure = createOpenAiCompatibleClient(CONFIG).complete(REQUEST);

    await expect(failure).rejects.toThrow(/LLM request failed/);
    await expect(failure).rejects.not.toBeInstanceOf(PermanentReviewError);
  });

  describe('the time it waits for an answer', () => {
    const waitedFor = async (config: typeof CONFIG & { timeoutMs?: number }) => {
      stubFetch({ choices: [{ message: { content: 'x' } }] });
      const timeout = vi.spyOn(AbortSignal, 'timeout');
      await createOpenAiCompatibleClient(config).complete(REQUEST);
      return timeout.mock.calls[0]?.[0];
    };

    it('is the worker limit unless told otherwise', async () => {
      expect(await waitedFor(CONFIG)).toBe(90_000);
    });

    it('can be made longer for a caller that is willing to wait', async () => {
      expect(await waitedFor({ ...CONFIG, timeoutMs: 240_000 })).toBe(240_000);
    });
  });

  it('recognises a used-up daily quota even when it is far down a long error body', async () => {
    // The quota detail comes after a long preamble, so the whole body has to be read.
    stubFetch(`${'Please check your plan. '.repeat(40)}Requests per day limit exceeded.`, 429);

    await expect(createOpenAiCompatibleClient(CONFIG).complete(REQUEST)).rejects.toBeInstanceOf(
      LlmQuotaError,
    );
  });

  it('fails with an output error when the reply has no message text', async () => {
    stubFetch({ choices: [{ message: { content: null } }] });

    await expect(createOpenAiCompatibleClient(CONFIG).complete(REQUEST)).rejects.toBeInstanceOf(
      LlmOutputError,
    );
  });

  it('fails with an output error when the reply is not a chat completion', async () => {
    stubFetch({ unexpected: 'shape' });

    await expect(createOpenAiCompatibleClient(CONFIG).complete(REQUEST)).rejects.toBeInstanceOf(
      LlmOutputError,
    );
  });
});
