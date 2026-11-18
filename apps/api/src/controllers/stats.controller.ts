// HTTP edge of the stats endpoints.
import type { RequestHandler } from 'express';
import { parseOrThrow } from '../lib/validation.js';
import { currentSession } from '../middleware/require-session.js';
import { scoreHistoryQuerySchema, statsQuerySchema } from '../schemas/review-query.schema.js';
import type { StatsService } from '../services/stats.service.js';

export function createStatsController(stats: StatsService) {
  const get: RequestHandler = async (req, res) => {
    const { repo } = parseOrThrow(statsQuerySchema, req.query, 'query');
    res.json(await stats.getStats(currentSession(req), repo));
  };

  const scoreHistory: RequestHandler = async (req, res) => {
    const { repo, limit } = parseOrThrow(scoreHistoryQuerySchema, req.query, 'query');
    res.json({ items: await stats.getScoreHistory(currentSession(req), repo, limit) });
  };

  return { get, scoreHistory };
}
