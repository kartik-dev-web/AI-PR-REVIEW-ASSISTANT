// GitHub API access for the worker, authenticated as the GitHub App
// installation that owns the repository. Everything else in the codebase
// talks to the GithubClient interface, never to Octokit.
import { readFileSync } from 'node:fs';
import { App, RequestError } from 'octokit';
import { PermanentReviewError } from '../errors/review-errors.js';

export interface PullRequestRef {
  installationId: number;
  repoFullName: string;
  prNumber: number;
}

export interface PullRequestFile {
  filename: string;
  // GitHub omits the patch for binary files and very large diffs.
  patch?: string | undefined;
}

export interface PullRequestSnapshot {
  headSha: string;
  state: 'open' | 'closed';
  files: PullRequestFile[];
}

export interface GithubClient {
  getPullRequest(ref: PullRequestRef): Promise<PullRequestSnapshot>;
  findSummaryComment(ref: PullRequestRef, marker: string): Promise<number | null>;
  createComment(ref: PullRequestRef, body: string): Promise<number>;
  // Returns false when the comment no longer exists, e.g. someone deleted it.
  updateComment(ref: PullRequestRef, commentId: number, body: string): Promise<boolean>;
}

const PAGE_SIZE = 100;

// Turns GitHub errors into the retry decision the worker needs. A 403 can mean
// either "the App lacks a permission" (permanent) or "rate limited" (worth
// retrying), and GitHub tells them apart through the rate limit headers.
export function classifyGithubError(err: unknown): unknown {
  if (!(err instanceof RequestError)) return err;

  const rateLimited =
    err.response?.headers['x-ratelimit-remaining'] === '0' ||
    err.response?.headers['retry-after'] !== undefined;
  const permanent =
    err.status === 401 || err.status === 404 || (err.status === 403 && !rateLimited);

  return permanent
    ? new PermanentReviewError(`GitHub rejected the request (${err.status}): ${err.message}`)
    : err;
}

function splitRepoName(repoFullName: string): { owner: string; repo: string } {
  const [owner, repo] = repoFullName.split('/');
  if (!owner || !repo) throw new PermanentReviewError(`Invalid repository name: ${repoFullName}`);
  return { owner, repo };
}

export function createGithubClient(config: {
  appId: number;
  privateKeyPath: string;
}): GithubClient {
  // Read at startup so a wrong path stops the worker immediately.
  const app = new App({
    appId: config.appId,
    privateKey: readFileSync(config.privateKeyPath, 'utf8'),
  });

  // Octokit instances for an installation cache and refresh their own tokens.
  async function forRepo(ref: PullRequestRef) {
    return {
      octokit: await app.getInstallationOctokit(ref.installationId),
      ...splitRepoName(ref.repoFullName),
    };
  }

  async function translated<T>(call: () => Promise<T>): Promise<T> {
    try {
      return await call();
    } catch (err) {
      throw classifyGithubError(err);
    }
  }

  return {
    getPullRequest: (ref) =>
      translated(async () => {
        const { octokit, owner, repo } = await forRepo(ref);
        const params = { owner, repo, pull_number: ref.prNumber };
        const { data: pull } = await octokit.rest.pulls.get(params);
        const files = await octokit.paginate(octokit.rest.pulls.listFiles, {
          ...params,
          per_page: PAGE_SIZE,
        });
        return {
          headSha: pull.head.sha,
          state: pull.state,
          files: files.map(({ filename, patch }) => ({ filename, patch })),
        };
      }),

    findSummaryComment: (ref, marker) =>
      translated(async () => {
        const { octokit, owner, repo } = await forRepo(ref);
        const pages = octokit.paginate.iterator(octokit.rest.issues.listComments, {
          owner,
          repo,
          issue_number: ref.prNumber,
          per_page: PAGE_SIZE,
        });
        for await (const { data } of pages) {
          // Only comments written by a bot count, so a human quoting the
          // marker is never mistaken for our summary.
          const ours = data.find(
            (comment) => comment.user?.type === 'Bot' && comment.body?.includes(marker),
          );
          if (ours) return ours.id;
        }
        return null;
      }),

    createComment: (ref, body) =>
      translated(async () => {
        const { octokit, owner, repo } = await forRepo(ref);
        const { data } = await octokit.rest.issues.createComment({
          owner,
          repo,
          issue_number: ref.prNumber,
          body,
        });
        return data.id;
      }),

    updateComment: (ref, commentId, body) =>
      translated(async () => {
        const { octokit, owner, repo } = await forRepo(ref);
        try {
          await octokit.rest.issues.updateComment({ owner, repo, comment_id: commentId, body });
          return true;
        } catch (err) {
          if (err instanceof RequestError && err.status === 404) return false;
          throw err;
        }
      }),
  };
}
