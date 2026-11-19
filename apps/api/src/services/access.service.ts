// Works out which repositories a logged-in user may see: those where this
// GitHub App is installed and the user has access. Every review query is
// scoped by this list.
import { UnauthorizedError } from '../errors/app-error.js';
import type { GithubUserClient } from '../integrations/github-user.js';
import {
  type AccessibleRepo,
  cacheRepos,
  deleteSession,
  findCachedRepos,
} from '../repositories/session.repository.js';
import type { Session } from './auth.service.js';

// Short enough that losing access on GitHub takes effect within minutes, long
// enough that a page load does not call GitHub every time.
const CACHE_SECONDS = 5 * 60;

export function createAccessService(github: GithubUserClient) {
  async function listRepos(session: Session): Promise<AccessibleRepo[]> {
    const cached = await findCachedRepos(session.id);
    if (cached) return cached;

    try {
      const repos = await github.listAccessibleRepos(session.accessToken);
      await cacheRepos(session.id, repos, CACHE_SECONDS);
      return repos;
    } catch (err) {
      // The token no longer works, so the session is useless as well.
      if (err instanceof UnauthorizedError) await deleteSession(session.id);
      throw err;
    }
  }

  return { listRepos };
}

export type AccessService = ReturnType<typeof createAccessService>;
