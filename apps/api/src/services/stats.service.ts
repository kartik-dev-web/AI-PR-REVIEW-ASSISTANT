// Numbers for the dashboard's stat cards and score chart.
import { NotFoundError } from '../errors/app-error.js';
import {
  computeStats,
  listScoreHistory,
  type ScorePoint,
} from '../repositories/review-query.repository.js';
import type { AccessService } from './access.service.js';
import type { Session } from './auth.service.js';
import { scopeToRepo } from './review-query.service.js';

export interface Stats {
  totalReviews: number;
  failedReviews: number;
  // One decimal place; null when nothing has been reviewed yet.
  averageScore: number | null;
  highRiskPrs: number;
  openIssues: number;
}

const roundToTenth = (value: number): number => Math.round(value * 10) / 10;

export function createStatsService(access: AccessService) {
  async function getStats(session: Session, repo?: string): Promise<Stats> {
    const repos = await access.listRepos(session);
    const raw = await computeStats(scopeToRepo(repos, repo));
    return {
      ...raw,
      averageScore: raw.averageScore === null ? null : roundToTenth(raw.averageScore),
    };
  }

  async function getScoreHistory(
    session: Session,
    repo: string,
    limit: number,
  ): Promise<ScorePoint[]> {
    const [repoId] = scopeToRepo(await access.listRepos(session), repo);
    if (repoId === undefined) throw new NotFoundError('Repository not found');
    return listScoreHistory(repoId, limit);
  }

  return { getStats, getScoreHistory };
}

export type StatsService = ReturnType<typeof createStatsService>;
