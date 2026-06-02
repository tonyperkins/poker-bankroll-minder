# syntax=docker/dockerfile:1

# ============================================================
# Stage 1 — Build the Vite SPA with Node 20
# ============================================================
# Node 20 is required: the PWA/terser build pipeline needs a global `crypto`
# that Node 18 lacks (see .nvmrc / package.json engines).
FROM node:20-alpine AS builder

WORKDIR /app

# Install dependencies first for better layer caching.
COPY package.json package-lock.json* ./
RUN npm ci

# COPY . . then build — env vars will be injected at RUNTIME via entrypoint script,
# not baked in at build time. This allows Dockhand to manage credentials.
COPY . .
RUN npm run build

# ============================================================
# Stage 2 — Serve the static build with nginx
# ============================================================
FROM nginx:1.27-alpine AS runner

# SPA routing + PWA-aware cache headers.
COPY nginx.conf /etc/nginx/conf.d/default.conf

COPY --from=builder /app/dist /usr/share/nginx/html

# Runtime entrypoint: generates env-config.js from env vars before starting nginx.
# This allows Dockhand to inject credentials at container start, not build.
COPY docker-entrypoint.sh /docker-entrypoint.sh
RUN chmod +x /docker-entrypoint.sh

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://localhost/ >/dev/null 2>&1 || exit 1

ENTRYPOINT ["/docker-entrypoint.sh"]
