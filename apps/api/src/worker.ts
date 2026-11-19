// Worker entrypoint: runs review jobs from the queue until asked to stop.
import { env } from './config/index.js';
import { createGithubClient } from './integrations/github.js';
import { createOpenAiCompatibleClient } from './integrations/llm/openai-compatible.js';
import { logger } from './lib/logger.js';
import { connectMongo, disconnectMongo } from './lib/mongo.js';
import { closeRedis } from './lib/redis.js';
import { onShutdown } from './lib/shutdown.js';
import { startReviewWorker } from './queue/review.worker.js';
import { createReviewService } from './services/review.service.js';

// Long enough for a review in flight to finish. If it does not, the job is
// not lost: BullMQ notices the stalled job and retries it.
const SHUTDOWN_TIMEOUT_MS = 30_000;

await connectMongo();

const service = createReviewService({
  github: createGithubClient({
    appId: env.GITHUB_APP_ID,
    privateKeyPath: env.GITHUB_APP_PRIVATE_KEY_PATH,
  }),
  llm: createOpenAiCompatibleClient({
    baseUrl: env.LLM_BASE_URL,
    apiKey: env.LLM_API_KEY,
    model: env.LLM_MODEL,
  }),
});
const worker = startReviewWorker(service);
logger.info({ model: env.LLM_MODEL }, 'Review worker started');

onShutdown(async () => {
  // close() waits for jobs that are running before it resolves.
  await worker.close();
  await closeRedis();
  await disconnectMongo();
}, SHUTDOWN_TIMEOUT_MS);
