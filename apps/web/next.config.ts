import type { NextConfig } from 'next';

// The browser talks only to this origin; /api is forwarded to the API server.
// That keeps the login cookie same-origin, so no CORS setup is needed.
const API_URL = process.env.API_URL ?? 'http://localhost:4000';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  rewrites() {
    return Promise.resolve([{ source: '/api/:path*', destination: `${API_URL}/:path*` }]);
  },
};

export default nextConfig;
