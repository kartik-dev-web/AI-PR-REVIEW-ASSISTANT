// HTTP edge of the repository list that feeds the dashboard's repo filter.
import type { RequestHandler } from 'express';
import { currentSession } from '../middleware/require-session.js';
import type { AccessService } from '../services/access.service.js';

export function createRepoController(access: AccessService) {
  const list: RequestHandler = async (req, res) => {
    const repos = await access.listRepos(currentSession(req));
    // The installation ID is an internal detail the dashboard does not need.
    res.json({ items: repos.map(({ id, fullName }) => ({ id, fullName })) });
  };

  return { list };
}
