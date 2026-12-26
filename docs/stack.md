# Stack: "for X, use Y"

Add a row **in the same commit** that adds the dependency. When something is replaced, update its row (don't leave both).
Last reviewed: 2026-12-25 (versions from `package.json`)

| For… | Use | Not | Why | Since |
|---|---|---|---|---|
| package manager | pnpm 11 | bun, npm, yarn | Next + Payload tooling expects it (playbook exception); build-script approvals, security overrides and ignored advisories in `pnpm-workspace.yaml`; version and checksum in `packageManager` | 2026-07 |
| runtime | Node 26 LTS (Debian `slim` images, CI) | Node 22 | Payload 3.97 and Next 16.5 support it; same major as the dev machine. One major everywhere, checked by `tests/fitness/image-supply-chain.test.ts` | 2026-12-25 |
| app framework | Next.js 16.5 (App Router), React 19.3 | TanStack Start (house default) | Payload 3 runs inside Next | 2026-07 |
| CMS | Payload 3.97 (`@payloadcms/next`, `ui`, `richtext-lexical`, `live-preview-react`) | — | code-first config, runs in the Next app; 3.85 → 3.93 on 2026-11-20 and 3.94 → 3.97 on 2026-12-25 for security advisories | 2026-11 |
| Claude / AI access to content | `@payloadcms/plugin-mcp` 3.97 (`/api/mcp`, per-user API keys) | a chat panel in the admin on the Verein's API key | official plugin; editors use their own Claude, keys act as their CMS user, Payload access applies; writes forced to drafts (docs/CLAUDE-MCP.md) | 2026-11 |
| German CMS admin | `@payloadcms/translations` 3.97.0 (`de` only; same version as Payload) | own translation strings | Payload's official translation; keep it on Payload's version when upgrading | 2026-12-25 |
| schemas for MCP tool input | `zod` 3.25 (same version as plugin-mcp) | zod 4, hand-written checks | the plugin's tool API takes zod 3 shapes; zod 4 fails the typecheck (tried 2026-12-25); one zod copy in the tree | 2026-11 |
| database | SQLite via `@payloadcms/db-sqlite` (dev `push`, prod migrations) | Postgres | one file on a volume; enough for a Verein site | 2026-07 |
| roles / permissions | `payload-rbac-plugin` 1.1 + own `src/plugins/editorial` (review workflow) | hand-rolled role fields | RBAC CRUD gating; editorial roles were unified onto RBAC 2026-07-24 | 2026-07 |
| login (SSO) | `payload-oauth2` 1.0 against Kanidm (`src/plugins/oidc`) | — | Kanidm is the Verein IdP (setup in `DEPLOY.md`) | 2026-07 |
| checking login tokens | `jose` 6.3 (Payload and payload-oauth2 bring their own 5.10) | own HMAC check | replaces payload-oauth2's check, which re-created deleted accounts (`src/plugins/oidc/sessionStrategy.ts`) | 2026-12-25 |
| images | `sharp` 0.35 (Payload sizes + static WebP ladder) | `unoptimized: true` | `srcset` survives static publishing (`docs/runtime-traps.md`) | 2026-07 |
| styling | Tailwind v4 (CSS-first `@theme`, `@tailwindcss/postcss`) | `tailwind.config.ts`, component CSS in globals | tokens in one place, utilities in components | 2026-07 |
| icons | Font Awesome 7 SVG React components | emoji, inline SVG, FA webfont | tree-shakeable, SSR-safe, no font requests | 2026-07 |
| brand logos missing from FA (OpenStreetMap, Google Maps, Matrix) | Simple Icons 13.21.0 paths, inlined as `<svg>` (CC0-1.0) | adding the `simple-icons` package | only three paths needed; no dependency for that. Everything else stays Font Awesome | 2026-11-22 |
| fonts | `next/font/google` (Archivo Black, IBM Plex Sans) | CSS `@import` | Turbopack strips remote `@import` | 2026-07 |
| generated preview pictures (shared workshop links without a photo) | `ImageResponse` from `next/og`, with Archivo Black as TTF in `src/lib/workshopCard/` (SIL OFL 1.1, from Google Fonts v25) | the web font of `next/font`, a font dependency | part of Next; its renderer can't read the WOFF2 files `next/font` downloads | 2026-12-26 |
| calendar feeds in (iCal parsing, RRULE expansion) | `ical.js` 2.2.1 | `node-ical` (pulls in `rrule`, `moment-timezone`), hand-written parser | no dependencies, handles VTIMEZONE, EXDATE and moved/cancelled single dates; used server-side only for the start-page opening hours (S5.12) and the Offene Tür dates for search engines (S10.5) | 2026-11-25 |
| QR codes (donation page: bank-transfer GiroCode, PayPal link) | `uqr` 0.1.3 (unjs) | `qrcode` (pulls in yargs/pngjs), online generators | no dependencies, SVG on the server; the EPC payload is built and IBAN-checked in `src/lib/epcQr.ts`, so the code always matches the CMS (S5.14) | 2026-11-26 |
| types | TypeScript 7 (dev only) | TypeScript 6 | typecheck in about a second; the MCP plugin gets its own TypeScript 6 (`packageExtensions` in `pnpm-workspace.yaml`), remove that once it stops using it | 2026-12-25 |
| lint + format | Biome 2.6 (code, CSS, YAML; not Markdown) | eslint, prettier | one fast tool | 2026-07 |
| tests | vitest 5 (integration on a temp SQLite per file, fitness tests) | jest | Payload boots in-process | 2026-11 |
| script runner | `tsx` | ts-node | runs `scripts/*.ts` | 2026-07 |
| static hosting | nginx 1.30 image or FTP webspace (`.htaccess`) | Node on the public host | public site needs no server; see `docs/STATIC.md` | 2026-07 |
| backups | restic 0.20 sidecar (`Dockerfile.backup`, built from source with current Go): SQLite online `.backup` + media, nightly | host-level volume snapshots, cron in the app image | encrypted, deduplicated, any off-site backend; retention + `check` built in | 2026-11 |
| hearing about updates | Renovate (Mend-hosted app, `renovate.json`) | Dependabot | also covers image digests, versions in scripts, Go modules and the pnpm checksum, and collects them on Mondays (docs/UPDATES.md) | 2026-12-25 |
| known vulnerabilities in the published images | Trivy 0.77 daily, tickets by `scripts/vulnerability-tickets/` | GitHub code scanning alerts (nobody gets a mail), a red run (nobody looked for four weeks) | one ticket per thing to update, closes by itself | 2026-12-25 |
| system packages in images | `scripts/install-apt.sh` (Debian snapshot of the base image's day) | plain `apt-get install`, Alpine packages | the pinned base image decides their versions; Alpine deletes old ones, so a pin there breaks the build | 2026-12-25 |
| CI / registry | GitHub Actions → GHCR | Docker Hub | playbook D3 | 2026-07 |

## Deliberately not used
- `output: 'standalone'` — flaky with Payload's admin/api routes (`docs/runtime-traps.md`).
- `next export` — the app also hosts `/admin` and `/api` and frontend routes are dynamic; the static site is a crawl (`docs/DECISIONS.md`).
