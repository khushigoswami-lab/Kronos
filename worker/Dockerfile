# BNI Fetch Worker - Playwright (Chromium-only) report downloader
# Build context is the parent directory (kronos/).
#
# Two-stage build:
#   Stage 1 (build):   full deps -> generate Prisma -> compile TS ->
#                      prune to prod-only deps
#   Stage 2 (runtime): slim node + tini + Chromium-only + non-root
#
# Verified worker only uses Chromium - see worker/src/batch-download.ts and
# worker/src/browser/manager.ts. If you ever add Firefox/Webkit, expand
# the `playwright install` line accordingly.
#
# Estimated size: ~1.4 GB (was 3.58 GB on the previous full-playwright base).
#
# Review notes (applied 2026-05-01 from independent code review):
#   - tini as PID 1 — node alone swallows SIGTERM; without tini, `docker stop`
#     hits the 10s timeout and SIGKILLs mid-scrape.
#   - non-root runtime user (worker, uid 10001). Chromium sandboxing works
#     fine non-root in a container.
#   - Collapsed the previous deps + build stages into one — the deps stage
#     was being re-COPY'd in build with no cache benefit.

ARG NODE_VERSION=20

# Stage 1: build - full deps, generate Prisma, compile TS, prune to prod
FROM node:${NODE_VERSION}-bookworm-slim AS build
WORKDIR /app
COPY worker/package.json worker/package-lock.json* ./
RUN npm ci
COPY prisma ./prisma/
RUN npx prisma generate
COPY worker/src ./src/
COPY worker/tsconfig.json ./
RUN npm run build && npm prune --production

# Stage 2: runtime - slim base, tini, Chromium only, non-root
FROM node:${NODE_VERSION}-bookworm-slim AS runtime
WORKDIR /app
ENV NODE_ENV=production \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# tini for proper signal handling so docker stop is graceful
RUN apt-get update && \
    apt-get install -y --no-install-recommends tini && \
    rm -rf /var/lib/apt/lists/*

# Pruned (prod-only) node_modules from build stage
COPY --from=build /app/node_modules ./node_modules

# Install Chromium + the OS deps it needs (fonts, audio libs, etc).
# --with-deps uses apt under the hood, so we clean apt cache after.
RUN npx playwright install chromium --with-deps && \
    rm -rf /var/lib/apt/lists/*

COPY --from=build /app/dist ./dist
COPY --from=build /app/prisma ./prisma

# Non-root user. Chromium runs fine non-root inside a container.
RUN useradd -m -u 10001 -s /bin/bash worker && \
    chown -R worker:worker /app /ms-playwright
USER worker

ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["node", "dist/index.js"]
