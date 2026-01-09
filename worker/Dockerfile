# BNI Fetch Worker - Playwright-based report downloader
# Build context is the parent directory (GoGreen/)
FROM mcr.microsoft.com/playwright:v1.57.0-jammy

WORKDIR /app

# Copy package files from worker directory
COPY worker/package.json worker/package-lock.json* ./

# Install ALL dependencies (including dev for TypeScript build)
RUN npm ci

# Copy Prisma schema
COPY prisma ./prisma/

# Generate Prisma client
RUN npx prisma generate

# Copy worker source
COPY worker/src ./src/
COPY worker/tsconfig.json ./

# Build TypeScript
RUN npm run build

# Remove dev dependencies after build
RUN npm prune --production

# Set environment
ENV NODE_ENV=production
ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright

# Run worker
CMD ["node", "dist/index.js"]
