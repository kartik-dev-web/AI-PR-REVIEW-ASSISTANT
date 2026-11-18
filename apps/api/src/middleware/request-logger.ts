// Logs every request and attaches a child logger (req.log) that carries the
// request ID, so all log lines for one request can be correlated.
import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { logger } from '../lib/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';
const HEALTH_PATH = '/health';

interface LoggedRequest {
  id?: unknown;
  method?: string;
  url?: string;
  remoteAddress?: string;
}

function withoutQuery(url: string | undefined): string | undefined {
  const queryStart = url?.indexOf('?') ?? -1;
  return queryStart === -1 ? url : url?.slice(0, queryStart);
}

// Logged requests keep only what helps debugging. Headers are dropped because
// they carry the session cookie, and the query string is dropped because the
// OAuth callback puts a one-time login code in it.
export function serializeRequest(req: LoggedRequest) {
  return {
    id: req.id,
    method: req.method,
    url: withoutQuery(req.url),
    remoteAddress: req.remoteAddress,
  };
}

// Response headers include Set-Cookie with the new session ID.
export function serializeResponse(res: { statusCode?: number }) {
  return { statusCode: res.statusCode };
}

export const requestLogger = pinoHttp({
  logger,
  serializers: { req: serializeRequest, res: serializeResponse },
  // Health probes arrive every few seconds and would drown out real traffic.
  autoLogging: { ignore: (req) => req.url === HEALTH_PATH },
  genReqId: (req, res) => {
    // Reuse an upstream ID when a proxy already assigned one.
    const incoming = req.headers[REQUEST_ID_HEADER];
    const id = typeof incoming === 'string' && incoming.length > 0 ? incoming : randomUUID();
    res.setHeader(REQUEST_ID_HEADER, id);
    return id;
  },
});
