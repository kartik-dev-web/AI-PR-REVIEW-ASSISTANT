// Liveness check used by Docker, the load balancer, and uptime monitors.
import type { RequestHandler } from 'express';

export const getHealth: RequestHandler = (_req, res) => {
  res.json({ status: 'ok', uptimeSeconds: Math.round(process.uptime()) });
};
