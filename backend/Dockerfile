# ==============================================================================
# TIET-Sync Backend Production Dockerfile
# Multi-stage build: Builder -> Slim Production Runtime
# ==============================================================================

# Stage 1: Builder
FROM node:20-alpine AS builder

WORKDIR /app

# Install build dependencies
RUN apk add --no-cache python3 make g++

COPY package.json package-lock.json tsconfig.json tsconfig.server.json ./
COPY prisma ./prisma

# Use PostgreSQL schema as active Prisma schema inside container
RUN cp prisma/schema.postgresql.prisma prisma/schema.prisma

# Install all dependencies (including dev for typescript and prisma)
RUN npm ci

# Copy backend source code
COPY server ./server

# Generate Prisma Client for PostgreSQL
RUN npx prisma generate

# Compile TypeScript backend into dist/server
RUN npm run build:backend

# Stage 2: Production Runtime
FROM node:20-alpine AS runner

WORKDIR /app

# Install curl for container HEALTHCHECK and openssl for Prisma engines
RUN apk add --no-cache curl openssl

ENV NODE_ENV=production
ENV PORT=5050

COPY package.json package-lock.json ./
COPY prisma ./prisma

# Use PostgreSQL schema as active Prisma schema inside container
RUN cp prisma/schema.postgresql.prisma prisma/schema.prisma

# Install production dependencies + prisma CLI & tsx for production migrations/seeding
RUN npm ci --omit=dev && npm install --no-save prisma@6.19.3 tsx@4.23.15

# Generate Prisma Client in production environment
RUN npx prisma generate

# Copy compiled backend from builder
COPY --from=builder /app/dist/server ./dist/server

# Copy views, templates and static assets
COPY server/src/views ./server/src/views
COPY server/public ./server/public
COPY public ./public
COPY openapi.json ./openapi.json

# Create uploads directory and set permissions for non-root user
RUN mkdir -p uploads && chown -R node:node /app

USER node

EXPOSE 5050

HEALTHCHECK --interval=30s --timeout=5s --start-period=15s --retries=3 \
  CMD curl -f http://localhost:5050/api/ready || exit 1

CMD ["node", "dist/server/index.js"]
