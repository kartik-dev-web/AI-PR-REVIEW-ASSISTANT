// Process-wide structured logger. Everything logs through this so output is
// JSON in production and carries request or job IDs via child loggers.
import { pino } from 'pino';
import { env } from '../config/index.js';

export const logger = pino({
  level: env.LOG_LEVEL,
  // Pretty output is for humans at a terminal only; production stays JSON so
  // log aggregators can parse it.
  ...(env.NODE_ENV === 'development' && {
    transport: { target: 'pino-pretty', options: { colorize: true } },
  }),
});
