// HTTP edge of the live update stream (Server-Sent Events): keeps one response
// open and writes an event to it whenever a review the user can see changes.
import type { RequestHandler } from 'express';
import { currentSession } from '../middleware/require-session.js';
import type { EventStreamService } from '../services/event-stream.service.js';

// Proxies and load balancers close connections that stay silent, so a comment
// line goes out regularly. Browsers ignore comment lines.
const HEARTBEAT_MS = 25_000;
// How long the browser waits before reconnecting after the connection drops.
const RECONNECT_MS = 5_000;

export function createEventsController(events: EventStreamService) {
  const stream: RequestHandler = async (req, res) => {
    const session = currentSession(req);
    const heartbeat = setInterval(() => res.write(': ping\n\n'), HEARTBEAT_MS);

    // Registered before any header is written, so a refusal (too many open
    // streams) is still an ordinary error response.
    let leave: () => void;
    try {
      leave = await events.add({
        session,
        send: (item) => res.write(`event: review\ndata: ${JSON.stringify(item)}\n\n`),
        close: () => res.end(),
      });
    } catch (err) {
      clearInterval(heartbeat);
      throw err;
    }

    // However the response ends (the browser left, or the server ended it),
    // stop the timer and stop sending to it.
    res.on('close', () => {
      clearInterval(heartbeat);
      leave();
    });

    // `no-transform` stops compressing proxies (including the dashboard's own)
    // from holding events back to fill a buffer.
    res.set({
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      Connection: 'keep-alive',
      // Tells nginx-style proxies not to buffer this response either.
      'X-Accel-Buffering': 'no',
    });
    res.flushHeaders();
    res.write(`retry: ${RECONNECT_MS}\n\n`);
  };

  return { stream };
}
