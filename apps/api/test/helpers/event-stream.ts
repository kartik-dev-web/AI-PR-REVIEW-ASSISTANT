// A minimal Server-Sent Events reader for tests: opens a stream over real HTTP
// and hands back one frame at a time.

export interface Frame {
  event?: string;
  data?: string;
  comment?: string;
  retry?: string;
}

const DEFAULT_TIMEOUT_MS = 3_000;

function parseFrame(raw: string): Frame {
  const frame: Frame = {};
  for (const line of raw.split('\n')) {
    if (line.startsWith(':')) frame.comment = line.slice(1).trim();
    else if (line.startsWith('event:')) frame.event = line.slice(6).trim();
    else if (line.startsWith('data:')) frame.data = line.slice(5).trim();
    else if (line.startsWith('retry:')) frame.retry = line.slice(6).trim();
  }
  return frame;
}

function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Timed out after ${ms}ms waiting for ${what}`));
    }, ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    clearTimeout(timer);
  });
}

export async function openEventStream(url: string, cookie: string) {
  const controller = new AbortController();
  const response = await fetch(url, { headers: { cookie }, signal: controller.signal });
  const reader = response.body?.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  async function nextFrame(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<Frame> {
    if (!reader) throw new Error('The response has no body');
    for (;;) {
      const end = buffer.indexOf('\n\n');
      if (end !== -1) {
        const raw = buffer.slice(0, end);
        buffer = buffer.slice(end + 2);
        return parseFrame(raw);
      }
      const chunk = await withTimeout(reader.read(), timeoutMs, 'the next frame');
      if (chunk.done) throw new Error('The stream ended');
      buffer += decoder.decode(chunk.value as Uint8Array, { stream: true });
    }
  }

  // The next review event, skipping the retry hint and heartbeat comments.
  async function nextReview(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<unknown> {
    for (;;) {
      const frame = await nextFrame(timeoutMs);
      if (frame.event === 'review' && frame.data) return JSON.parse(frame.data) as unknown;
    }
  }

  // Resolves true when the server ends the stream.
  async function ended(timeoutMs = DEFAULT_TIMEOUT_MS): Promise<boolean> {
    if (!reader) return true;
    for (;;) {
      const chunk = await withTimeout(reader.read(), timeoutMs, 'the stream to end');
      if (chunk.done) return true;
    }
  }

  return {
    response,
    nextFrame,
    nextReview,
    ended,
    close: () => {
      controller.abort();
    },
  };
}
