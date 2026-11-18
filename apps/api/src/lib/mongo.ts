// Owns the MongoDB connection lifecycle and the driver-specific error checks,
// so the rest of the code never inspects raw driver errors.
import mongoose from 'mongoose';
import { env } from '../config/index.js';
import { logger } from './logger.js';

const DUPLICATE_KEY_CODE = 11000;

// Fail quickly when the database is unreachable instead of hanging on boot.
const SERVER_SELECTION_TIMEOUT_MS = 5_000;

export async function connectMongo(): Promise<void> {
  await mongoose.connect(env.MONGODB_URI, {
    serverSelectionTimeoutMS: SERVER_SELECTION_TIMEOUT_MS,
  });
  logger.info('MongoDB connected');
}

export async function disconnectMongo(): Promise<void> {
  await mongoose.disconnect();
}

export function isDuplicateKeyError(err: unknown): boolean {
  return err instanceof mongoose.mongo.MongoServerError && err.code === DUPLICATE_KEY_CODE;
}
