// Shapes of the GitHub webhook input this service relies on. Only the fields
// that are actually read are declared; GitHub sends far more.
import { z } from 'zod';

export const webhookHeadersSchema = z.object({
  'x-github-event': z.string().min(1),
  'x-github-delivery': z.string().min(1),
  'x-hub-signature-256': z.string().min(1),
});

export const pullRequestEventSchema = z.object({
  action: z.string(),
  number: z.number().int().positive(),
  pull_request: z.object({
    title: z.string(),
    html_url: z.url(),
    draft: z.boolean(),
    head: z.object({ sha: z.string().min(1) }),
    user: z.object({ login: z.string() }),
  }),
  repository: z.object({
    id: z.number().int(),
    full_name: z.string(),
  }),
  // Present only on events sent to a GitHub App, which is the only supported setup.
  installation: z.object({ id: z.number().int() }),
});

export type PullRequestEvent = z.infer<typeof pullRequestEventSchema>;
