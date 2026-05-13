# BNI Traffic Lights Report Tracker - Production Dockerfile
# Multi-stage build for optimized production image

# Stage 1: Dependencies
FROM node:20-alpine AS deps
# Install gcompat (provides libc6-compat) + openssl from vendored .apk files
# instead of fetching from dl-cdn.alpinelinux.org at build time. The CDN
# resolves transiently from this runner and broke 3 of the last 5 pipelines
# (MR-C deploy + MR-D ×2). Refresh procedure: see docker/vendor/README.md.
COPY docker/vendor/*.apk /tmp/vendor/
RUN apk add --no-network --no-cache /tmp/vendor/*.apk && rm -rf /tmp/vendor
WORKDIR /app

# Copy package files
COPY package.json package-lock.json* ./
RUN npm ci --only=production

# Stage 2: Builder
FROM node:20-alpine AS builder
COPY docker/vendor/*.apk /tmp/vendor/
RUN apk add --no-network --no-cache /tmp/vendor/*.apk && rm -rf /tmp/vendor
WORKDIR /app

# Copy package files and install ALL dependencies (including devDependencies)
COPY package.json package-lock.json* ./
RUN npm ci
# Ensure lightningcss native binary is available for Alpine/musl
RUN npm install lightningcss-linux-x64-musl 2>/dev/null || true

# Copy source code
COPY . .

# Generate Prisma client
RUN npx prisma generate

# Build the application
ENV NEXT_TELEMETRY_DISABLED=1
RUN npm run build

# Stage 3: Runner
FROM node:20-alpine AS runner
# su-exec is used by the entrypoint to drop privileges after perm fixups.
# Same vendored-.apk pattern as the deps/builder stages.
COPY docker/vendor/*.apk /tmp/vendor/
RUN apk add --no-network --no-cache /tmp/vendor/*.apk && rm -rf /tmp/vendor
WORKDIR /app

ARG IMAGE_TAG=dev
ENV NODE_ENV=production
ENV NEXT_TELEMETRY_DISABLED=1
ENV UPLOAD_DIR=/app/uploads
ENV IMAGE_TAG=$IMAGE_TAG

# Shared 'uploads' group (gid 2000) lets app + ppt-service both read/write
# the slide_content + members + profile volumes without matching UIDs.
# The app runs as nextjs; ppt-service joins the same gid 2000.
# See docker/entrypoint-app.sh for the setgid-dir + g+w self-heal step.
RUN addgroup --system --gid 2000 uploads && \
    addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 --ingroup nodejs nextjs && \
    addgroup nextjs uploads

# Copy built application
COPY --from=builder /app/public ./public
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static
COPY --from=builder /app/prisma ./prisma
COPY --from=builder /app/node_modules/.prisma ./node_modules/.prisma
COPY --from=builder /app/node_modules/prisma ./node_modules/prisma
COPY --from=builder /app/node_modules/@prisma ./node_modules/@prisma

# Make prisma CLI available in PATH for deploy migrations
RUN mkdir -p node_modules/.bin && ln -s ../prisma/build/index.js node_modules/.bin/prisma

# Pre-create upload dirs with nextjs:uploads + setgid so new subdirectories
# inherit the shared group. Covers the fresh-volume case; entrypoint handles
# drift on already-populated volumes at container start.
RUN mkdir -p /app/uploads \
             /app/public/uploads/slide-content \
             /app/public/uploads/members \
             /app/public/uploads/profile && \
    chown -R nextjs:uploads /app && \
    chmod 2775 /app/public/uploads \
               /app/public/uploads/slide-content \
               /app/public/uploads/members \
               /app/public/uploads/profile

# Entrypoint runs as root, self-heals upload ownership, drops to nextjs.
COPY --chmod=755 docker/entrypoint-app.sh /usr/local/bin/entrypoint.sh

EXPOSE 3000

ENV PORT=3000
ENV HOSTNAME="0.0.0.0"

# Health check
HEALTHCHECK --interval=30s --timeout=10s --start-period=5s --retries=3 \
  CMD node -e "require('http').get('http://localhost:3000/api/health', (res) => process.exit(res.statusCode === 200 ? 0 : 1)).on('error', () => process.exit(1))" || exit 1

ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]
CMD ["node", "server.js"]
