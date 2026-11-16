// The validated configuration for this process. Importing this module is what
// makes the app fail fast: a bad environment throws before anything starts.
import { parseEnv } from './env.js';

export const env = parseEnv(process.env);
