# syntax=docker/dockerfile:1.29.0@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Multi-stage build for the Payload + Next.js app (SQLite). Produces a small
# standalone runtime image. Build: docker build -t msb-homepage:latest .

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
ENV NEXT_TELEMETRY_DISABLED=1

# ---- dependencies ----
FROM base AS deps
WORKDIR /app
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml scripts/install-pnpm.mjs ./
# pnpm as pinned in package.json, version and checksum (Node 26 images have no corepack).
RUN node install-pnpm.mjs package.json /opt/pnpm && ln -s /opt/pnpm/bin/pnpm.mjs /usr/local/bin/pnpm
# Install scripts run only for packages on the allowlist (allowBuilds in
# pnpm-workspace.yaml). Every native module comes prebuilt, so no toolchain.
RUN pnpm install --frozen-lockfile

# ---- runtime dependencies only ----
# The runtime needs no linter, test runner or CSS toolchain (S6.8). Payload's CLI
# (migrate, run) brings its own tsx; plugin-mcp keeps its own TypeScript 6, which it
# calls at runtime (packageExtensions in pnpm-workspace.yaml).
# Next's SWC compiler only compiles (`next build`); `next start` never loads it,
# which is why Next's own standalone output leaves it out too.
FROM deps AS prod-deps
RUN pnpm prune --prod \
  && rm -rf node_modules/.pnpm/@next+swc-*

# ---- build ----
# Starts from deps rather than copying node_modules over: the copy took ~20 s
# per build and stored a second ~1 GB layer in the build cache (S6.10).
FROM deps AS builder
# Without the tutorial videos: the build never reads them, so a new video
# doesn't rebuild the app.
COPY --exclude=public/hilfe . .
# placeholders so config init during `next build` doesn't complain; no DB is touched
ENV PAYLOAD_SECRET=build-placeholder DATABASE_URI=file:/tmp/build.db
# Generate Payload's types first: src/payload-types.ts is git-ignored, so it is
# absent on a clean checkout (e.g. CI) and the type-checked build would fail on
# `@/payload-types`. It is derived from the config, so regenerating is correct.
RUN pnpm run generate:types && pnpm run build \
  # build-time cache only; `next start` never reads it (S6.8)
  && rm -rf .next/cache

# ---- runtime ----
# Regular `next start` (not standalone) — most reliable for Payload's admin/api
# routes and the Node-runtime proxy (legacy redirects).
# Plain Node, no package manager: the CMD runs the binaries directly, and npm
# only adds size and scan findings (S6.8).
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1
RUN rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx \
  && groupadd -g 1001 nodejs && useradd -u 1001 -g nodejs -m nextjs \
  # Volume mount points (named volumes inherit this ownership on first run).
  && mkdir -p /app/data /app/public/media && chown -R nextjs:nodejs /app/data /app/public

# Layers run from rarely to often changed (S6.10): a code change rebuilds only
# the last two, so a deploy pulls a few MB of src plus .next, not the assets.
# Assets come straight from the build context, not via the builder: their cache
# key is then their own content, so a fresh CI checkout still hits the cache.
COPY --from=prod-deps --chown=nextjs:nodejs /app/node_modules ./node_modules
# uploads/ holds the seed's source images (hero photos, legacy article images,
# Satzung PDF). The first-boot prod seed reads them from here and writes the
# resulting media onto the `media` volume. Not served directly.
COPY --chown=nextjs:nodejs uploads ./uploads
# The tutorial videos (~27 MB, S5.44) have their own layer: they rarely change,
# and a new logo or icon shouldn't ship them again.
COPY --chown=nextjs:nodejs public/hilfe ./public/hilfe
COPY --chown=nextjs:nodejs --exclude=hilfe public ./public
COPY --chown=nextjs:nodejs package.json next.config.mjs tsconfig.json ./
# From the builder: it carries the generated src/payload-types.ts.
COPY --from=builder --chown=nextjs:nodejs /app/src ./src
COPY --from=builder --chown=nextjs:nodejs /app/.next ./.next

USER nextjs
EXPOSE 3000
# migrate (schema) → seed roles/permissions (+ optional init admin) → start.
# All idempotent. Payload `push` is dev-only, so prod relies on migrations.
# Binaries run directly because the image has no package manager.
# `exec` makes the server PID 1, so `docker stop` ends it at once; without it the
# shell keeps the signal and Docker kills the server after its grace period (S2.14).
CMD ["sh", "-c", "node_modules/.bin/payload migrate && node_modules/.bin/payload run src/seed/prod.ts && exec node_modules/.bin/next start"]
