// GitHub access on behalf of a dashboard user: the OAuth login exchange and
// the lookups that need the user's own token. Everything else talks to the
// GithubUserClient interface, never to GitHub directly.
import { Octokit, RequestError } from 'octokit';
import { z } from 'zod';
import { UnauthorizedError } from '../errors/app-error.js';

export interface GithubUser {
  githubId: number;
  login: string;
  avatarUrl: string;
}

export interface GithubToken {
  accessToken: string;
  // GitHub Apps issue expiring tokens (8 hours); null if GitHub says nothing.
  expiresInSeconds: number | null;
}

export interface UserRepo {
  id: number;
  fullName: string;
  installationId: number;
}

export interface GithubUserClient {
  authorizeUrl(state: string): string;
  exchangeCode(code: string): Promise<GithubToken>;
  getUser(accessToken: string): Promise<GithubUser>;
  // Repositories of this App's installations that the user can access.
  listAccessibleRepos(accessToken: string): Promise<UserRepo[]>;
}

const AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const TOKEN_URL = 'https://github.com/login/oauth/access_token';
const PAGE_SIZE = 100;

// GitHub answers 200 even when the code is wrong, with the failure in the body.
const tokenResponseSchema = z.union([
  z.object({ access_token: z.string(), expires_in: z.number().optional() }),
  z.object({ error: z.string() }),
]);

interface Config {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

export function createGithubUserClient(config: Config): GithubUserClient {
  // An expired or revoked token surfaces as a 401 and means "log in again".
  async function withUserToken<T>(accessToken: string, call: (octokit: Octokit) => Promise<T>) {
    try {
      return await call(new Octokit({ auth: accessToken }));
    } catch (err) {
      if (err instanceof RequestError && err.status === 401) {
        throw new UnauthorizedError('GitHub session expired, please log in again');
      }
      throw err;
    }
  }

  return {
    authorizeUrl(state) {
      const params = new URLSearchParams({
        client_id: config.clientId,
        redirect_uri: config.redirectUri,
        state,
      });
      return `${AUTHORIZE_URL}?${params.toString()}`;
    },

    async exchangeCode(code) {
      const response = await fetch(TOKEN_URL, {
        method: 'POST',
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        body: JSON.stringify({
          client_id: config.clientId,
          client_secret: config.clientSecret,
          code,
          redirect_uri: config.redirectUri,
        }),
        signal: AbortSignal.timeout(15_000),
      });
      const parsed = tokenResponseSchema.safeParse(await response.json());
      if (!parsed.success || 'error' in parsed.data) {
        throw new UnauthorizedError('GitHub did not accept the login code');
      }
      return {
        accessToken: parsed.data.access_token,
        expiresInSeconds: parsed.data.expires_in ?? null,
      };
    },

    getUser: (accessToken) =>
      withUserToken(accessToken, async (octokit) => {
        const { data } = await octokit.rest.users.getAuthenticated();
        return { githubId: data.id, login: data.login, avatarUrl: data.avatar_url };
      }),

    listAccessibleRepos: (accessToken) =>
      withUserToken(accessToken, async (octokit) => {
        const installations = await octokit.paginate(
          octokit.rest.apps.listInstallationsForAuthenticatedUser,
          { per_page: PAGE_SIZE },
        );
        const perInstallation = await Promise.all(
          installations.map(async ({ id: installationId }) => {
            const repos = await octokit.paginate(
              octokit.rest.apps.listInstallationReposForAuthenticatedUser,
              { installation_id: installationId, per_page: PAGE_SIZE },
            );
            return repos.map((repo) => ({ id: repo.id, fullName: repo.full_name, installationId }));
          }),
        );
        return perInstallation.flat();
      }),
  };
}
