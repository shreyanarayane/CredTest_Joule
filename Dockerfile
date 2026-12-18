# =============================================================================
# Dockerfile — CreditRewardIQ Backend
# Purpose: Builds a production Node.js container for the Express REST API.
#          SQLite database file is stored at /app/data (mount a volume in
#          production so it persists across restarts).
# =============================================================================

# ── Build stage ──────────────────────────────────────────────────────────────
FROM node:20-alpine AS builder

WORKDIR /app

# Copy dependency manifests first (layer-cache friendly)
COPY package.json package-lock.json ./

# Install ALL deps (including devDependencies — needed for better-sqlite3 build)
RUN npm ci

# Copy the rest of the source
COPY . .

# ── Production stage ──────────────────────────────────────────────────────────
FROM node:20-alpine AS production

# Install OS libs required by better-sqlite3 native bindings
RUN apk add --no-cache python3 make g++

WORKDIR /app

# Copy dependency manifests
COPY package.json package-lock.json ./

# Install production deps only (better-sqlite3 must be rebuilt in this stage)
RUN npm ci --omit=dev

# Copy application source from builder
COPY --from=builder /app/src ./src
COPY --from=builder /app/.env.example ./.env.example

# Create data directory for SQLite database
RUN mkdir -p /app/data

# Expose the application port (matches asset.yaml container.port)
EXPOSE 3000

# Health check — Express server must respond on /health
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/health || exit 1

# Non-root user for security
RUN addgroup -S appgroup && adduser -S appuser -G appgroup
USER appuser

# Seed the DB then start the server
CMD ["sh", "-c", "node src/db/seed.js && node src/index.js"]
