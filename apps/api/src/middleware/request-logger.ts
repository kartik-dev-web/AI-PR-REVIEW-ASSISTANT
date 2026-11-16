// Logs every request and attaches a child logger (req.log) that carries the
// request ID, so all log lines for one request can be correlated.
import { randomUUID } from 'node:crypto';
import { pinoHttp } from 'pino-http';
import { logger } from '../lib/logger.js';

const REQUEST_ID_HEADER = 'x-request-id';
const HEALTH_PATH = '/health';

export const requestLogger = pinoHttp({
  logger,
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
