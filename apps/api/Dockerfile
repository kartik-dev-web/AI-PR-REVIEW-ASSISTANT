# One image runs both the API and the review worker; the command decides which.
# The build context is the repository root, because the API is an npm
# workspace and installs from the root lockfile:
#
#   docker build -f apps/api/Dockerfile -t pr-review-api .
#   docker run ... pr-review-api                              # the API
#   docker run ... pr-review-api node apps/api/dist/worker.js # the worker
ARG NODE_VERSION=24

# Everything needed to compile the TypeScript, then thrown away.
FROM node:${NODE_VERSION}-alpine AS build
WORKDIR /app
COPY package.json package-lock.json tsconfig.base.json ./
COPY apps/api/package.json apps/api/package.json
# The lockfile covers every workspace, so npm needs to see each manifest.
COPY apps/web/package.json apps/web/package.json
# Scripts are skipped: the root `prepare` script installs git hooks.
RUN --mount=type=cache,target=/root/.npm npm ci --workspace @pr-review/api --ignore-scripts
COPY apps/api apps/api
RUN npm run build --workspace @pr-review/api

# Only what the compiled code needs at run time, without dev tools.
FROM node:${NODE_VERSION}-alpine AS production-dependencies
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/api/package.json apps/api/package.json
COPY apps/web/package.json apps/web/package.json
RUN --mount=type=cache,target=/root/.npm npm ci --workspace @pr-review/api --omit=dev --ignore-scripts

FROM node:${NODE_VERSION}-alpine AS runtime
ENV NODE_ENV=production
WORKDIR /app
COPY --from=production-dependencies /app ./
COPY --from=build /app/apps/api/dist apps/api/dist
# The node user exists in the base image; nothing here needs root.
USER node
EXPOSE 4000
CMD ["node", "apps/api/dist/server.js"]
