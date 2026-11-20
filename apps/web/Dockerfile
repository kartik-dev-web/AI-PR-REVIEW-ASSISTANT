# The dashboard as a self-contained Next.js server. The build context is the
# repository root, because the dashboard is an npm workspace:
#
#   docker build -f apps/web/Dockerfile --build-arg API_URL=https://api.example.com -t pr-review-web .
ARG NODE_VERSION=24

FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
# Scripts are skipped: the root `prepare` script installs git hooks.
RUN --mount=type=cache,target=/root/.npm npm ci --workspace @pr-review/web --ignore-scripts
COPY apps/web apps/web

# The address of the API. Next.js reads it while building, to bake in the
# rewrite that forwards /api/* there, so it must be given as a build argument
# and cannot be changed by restarting the container.
ARG API_URL=http://api:4000
ENV API_URL=$API_URL \
    NEXT_OUTPUT=standalone \
    NEXT_TELEMETRY_DISABLED=1
RUN npm run build --workspace @pr-review/web

FROM node:${NODE_VERSION}-alpine AS runtime
ARG API_URL=http://api:4000
# The server-side pages call the API directly, with the same address.
ENV NODE_ENV=production \
    NEXT_TELEMETRY_DISABLED=1 \
    API_URL=$API_URL \
    PORT=3000 \
    HOSTNAME=0.0.0.0
WORKDIR /app
# The standalone output contains the server and only the packages it uses.
# Static files are served by that server but are not copied by the build.
COPY --from=build /app/apps/web/.next/standalone ./
COPY --from=build /app/apps/web/.next/static apps/web/.next/static
USER node
EXPOSE 3000
CMD ["node", "apps/web/server.js"]
