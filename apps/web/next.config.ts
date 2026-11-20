import { fileURLToPath } from 'node:url';
import type { NextConfig } from 'next';

// The browser talks only to this origin; /api is forwarded to the API server.
// That keeps the login cookie same-origin, so no CORS setup is needed.
const API_URL = process.env.API_URL ?? 'http://localhost:4000';

// The Docker image runs a self-contained build. It is switched on by an
// environment variable rather than always, because creating it on Windows needs
// symlink permissions that most developers have not granted.
const standalone = process.env.NEXT_OUTPUT === 'standalone';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(standalone && {
    output: 'standalone' as const,
    // The dashboard is a workspace, so its packages are hoisted to the
    // repository root; tracing has to start there or they would be left out.
    outputFileTracingRoot: fileURLToPath(new URL('../../', import.meta.url)),
  }),
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${API_URL}/:path*` }]);
  },
};

export default nextConfig;
