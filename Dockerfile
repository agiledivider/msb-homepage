# syntax=docker/dockerfile:1.29.0@sha256:572cebbc2b15e6f84c077742952674889cb63cd5e9b80abdffcbe587b6f19183
# Multi-stage build for the Payload + Next.js app (SQLite). Produces a small
# standalone runtime image. Build: docker build -t msb-homepage:latest .

FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e AS base
ENV NEXT_TELEMETRY_DISABLED=1
WORKDIR /app
COPY scripts/trim-modules.mjs scripts/stable-layers.mjs /opt/image/

# ---- what decides the installation ----
# package.json without its commands, so a new `pnpm …` command doesn't install
# everything again (S6.13).
FROM base AS manifest
COPY package.json /tmp/
RUN node -e 'const { scripts, ...rest } = JSON.parse(fs.readFileSync("/tmp/package.json", "utf8")); fs.writeFileSync("package.json", JSON.stringify(rest))'

# ---- dependencies ----
FROM base AS deps
COPY --from=manifest /app/package.json ./
COPY pnpm-lock.yaml pnpm-workspace.yaml scripts/install-pnpm.mjs ./
# pnpm as pinned in package.json, version and checksum (Node 26 images have no corepack).
RUN node install-pnpm.mjs package.json /opt/pnpm && ln -s /opt/pnpm/bin/pnpm.mjs /usr/local/bin/pnpm
# Install scripts run only for packages on the allowlist (allowBuilds in
# pnpm-workspace.yaml). Every native module comes prebuilt, so no toolchain.
# trim-modules.mjs says what is left out and why (S6.13).
RUN pnpm install --frozen-lockfile && node /opt/image/trim-modules.mjs build node_modules

# ---- runtime dependencies only ----
# The runtime needs no linter, test runner or CSS toolchain (S6.8). Payload's CLI
# (migrate, run) brings its own tsx; plugin-mcp keeps its own TypeScript 6, which it
# calls at runtime (packageExtensions in pnpm-workspace.yaml).
FROM deps AS prod-deps
RUN pnpm prune --prod \
  && node /opt/image/trim-modules.mjs runtime node_modules \
  # pnpm's own notes with the time of this installation; the image has no pnpm
  && rm -f node_modules/.modules.yaml node_modules/.pnpm-workspace-state-v1.json \
  && mkdir -p /layers/modules/app && mv node_modules /layers/modules/app/ \
  && node /opt/image/stable-layers.mjs /layers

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
# Called directly: `pnpm run` would first compare node_modules with package.json.
RUN node_modules/.bin/payload generate:types && node_modules/.bin/next build \
  # build-time cache only; `next start` never reads it (S6.8)
  && rm -rf .next/cache \
  # stops the build if the server needs a file the runtime modules lack
  && node /opt/image/trim-modules.mjs check .next \
  # most of .next stays the same in a code change, so it gets three layers
  && node /opt/image/stable-layers.mjs --split .next /layers \
  && mkdir -p /layers/src/app && mv src /layers/src/app/ \
  && node /opt/image/stable-layers.mjs /layers

# ---- files that go into the image unchanged ----
# Only to give them stable times: a fresh checkout would make each a new layer.
FROM base AS files
WORKDIR /layers
COPY uploads ./uploads/app/uploads
COPY public/hilfe ./videos/app/public/hilfe
COPY --exclude=hilfe public ./public/app/public
COPY package.json next.config.mjs tsconfig.json ./config/app/
RUN node /opt/image/stable-layers.mjs /layers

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

# One layer per thing that changes on its own (S6.10, S6.13). `--link` makes each
# independent of the ones before it, and stable-layers.mjs makes the same files
# the same layer, so a push and a deploy move only what really changed. Each
# /layers/<name> holds the whole path from /app on: a folder that COPY has to
# create gets the time of the build, and with it the layer a new identity.
# `--link` can't look up user names: 1001:1001 is nextjs:nodejs.
COPY --link --from=prod-deps --chown=1001:1001 /layers/modules /
# uploads/ holds the seed's source images (hero photos, Satzung PDF). The
# first-boot prod seed reads them from here and writes the resulting media onto
# the `media` volume. Not served directly.
COPY --link --from=files --chown=1001:1001 /layers/uploads /
# The tutorial videos (~22 MB, S5.44): a new logo or icon shouldn't ship them again.
COPY --link --from=files --chown=1001:1001 /layers/videos /
COPY --link --from=files --chown=1001:1001 /layers/public /
COPY --link --from=files --chown=1001:1001 /layers/config /
# From the builder: it carries the generated src/payload-types.ts.
COPY --link --from=builder --chown=1001:1001 /layers/src /
# .next in three parts: chunks made of packages only, those with the CMS, the rest.
COPY --link --from=builder --chown=1001:1001 /layers/next-packages /
COPY --link --from=builder --chown=1001:1001 /layers/next-cms /
COPY --link --from=builder --chown=1001:1001 /layers/next-site /

USER nextjs
EXPOSE 3000
# migrate (schema) → seed roles/permissions (+ optional init admin) → start.
# All idempotent. Payload `push` is dev-only, so prod relies on migrations.
# Binaries run directly because the image has no package manager.
# `exec` makes the server PID 1, so `docker stop` ends it at once; without it the
# shell keeps the signal and Docker kills the server after its grace period (S2.14).
CMD ["sh", "-c", "node_modules/.bin/payload migrate && node_modules/.bin/payload run src/seed/prod.ts && exec node_modules/.bin/next start"]
