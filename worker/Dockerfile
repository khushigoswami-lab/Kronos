# BNI Fetch Worker - Playwright (Chromium-only) report downloader
# Build context is the parent directory (kronos/), as before.
#
# Multi-stage:
#   Stage 1 (deps):    install ALL deps for build (TypeScript needs dev deps)
#   Stage 2 (build):   compile TS, generate Prisma, prune to production deps
#   Stage 3 (runtime): node-slim + only Chromium (no Firefox/Webkit)
#
# Verified worker only uses Chromium - see worker/src/batch-download.ts and
# worker/src/browser/manager.ts. If you ever add Firefox/Webkit code paths,
# expand the `playwright install` line accordingly.
#
# Estimated size: ~1.2-1.5 GB (was 3.58 GB on the previous full-playwright base).

# Stage 1: deps - install everything (build needs dev deps)
FROM node:20-bookworm-slim AS deps
WORKDIR /app
COPY worker/package.json worker/package-lock.json* ./
RUN npm ci

# Stage 2: build - generate Prisma, compile TS, prune dev deps
FROM node:20-bookworm-slim AS build
WORKDIR /app
COPY worker/package.json worker/package-lock.json* ./
COPY --from=deps /app/node_modules ./node_modules
COPY prisma ./prisma/
RUN npx prisma generate
COPY worker/src ./src/
COPY worker/tsconfig.json ./
RUN npm run build && npm prune --production

# Stage 3: runtime - slim node + Chromium only
FROM node:20-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Install Chromium + the OS deps it needs (fonts, audio libs, etc).
# --with-deps uses apt under the hood, so we clean apt cache after.
COPY --from=build /app/node_modules ./node_modules
RUN npx playwright install chromium --with-deps && \
    rm -rf /var/lib/apt/lists/*

COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma

CMD ["node", "dist/index.js"]
