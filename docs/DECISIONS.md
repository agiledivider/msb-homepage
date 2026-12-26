# Decisions

One entry per decision, so a choice is made once and recorded in one place. Supersede an entry with a new one; never edit history silently. Research docs link here, not the other way around.

Entries D-001 to D-004 were recorded retroactively on 2026-11-12 from the session notes kept at the time.

## D-001 Publish the public site as static files — Status: decided 2026-07-22
**Context:** the public site must be cheap and safe to host (Docker/nginx host or classic FTP webspace); Payload should not be publicly reachable.
**Options:** A) serve the Payload/Next app publicly; B) `next export`; C) crawl the running app into `dist/`.
**Decision:** C — `pnpm publish:static` crawls the app; Payload stays a local/private authoring instance.
**Why:**
- the app also hosts `/admin` and `/api`, and every frontend route is `force-dynamic`, so a literal export can't build;
- a static bundle has no `/admin`, which also sidesteps the demo-credentials go-live blocker;
- one bundle works on both targets: the publish step writes `nginx.conf` **and** `dist/.htaccess`.
**Evidence:** modelled on `~/Documents/workspace/payload-test` (`e435bbc`, `4bed8d9`); mechanics in `docs/STATIC.md`.
**Consequences:** no runtime API calls from the public site (`/events` no longer fetches `/api/events`); query-string views became client state mirrored with `history.replaceState`; the upcoming/past split is recomputed in the browser because a bundle goes stale; images need the pre-generated WebP ladder + custom loader; only media referenced in real HTML attributes is copied.
**Revisit when:** the site needs per-request personalisation or member login on the public pages.

## D-002 No password gate in front of the app — Status: decided 2026-07-22
**Context:** a Basic Auth gate in `src/proxy.ts` hid the pre-launch app.
**Decision:** removed on Falk's instruction; `src/proxy.ts` only does the legacy Joomla 301s.
**Consequences:** any Payload deployment is public the moment it has a URL; the demo-image credentials item in `docs/BACKLOG.md` is an unconditional go-live blocker. If a gate returns it must live in `proxy.ts` (Edge middleware can't read runtime env).
**Revisit when:** a Payload instance has to be reachable before launch.

## D-003 Replace makerspacebonn.de and keep its URLs — Status: decided 2026-07
**Context:** the old Joomla site is still online and has inbound links.
**Decision:** the new site replaces it; migrated articles keep their `legacyId`, and old Joomla URLs 301 to the new paths (`src/lib/legacyRedirects.ts`, `src/proxy.ts`; the static publisher emits the same rules).
**Consequences:** articles that are not migrated 404; scope of the remaining ~328 articles is open in `docs/BACKLOG.md`.

## D-004 Keep the true 3D prism hero on all widths — Status: decided 2026-07
**Context:** the prism flattened on iPhone, and the prototype used a single-face flip on mobile.
**Decision:** Falk chose the true prism on mobile too; the iPhone bug was `overflow-x:hidden` on `html,body`, not WebKit itself.
**Consequences:** no clipping `overflow` on any prism ancestor; the scene is inset instead (`docs/runtime-traps.md`).
**Revisit when:** a supported browser can't render it.

## D-005 The CMS reaches backups only through the backup container's API — Status: decided 2026-11-22
**Context:** admins should see, download and restore backups in the CMS (E8). Until now only the `backup` container held the restic password and repository credentials.
**Options:** A) the backup container serves a small internal API with a shared token, and the CMS calls it after checking that the user is an admin (the publish-service pattern); B) the app container gets restic and the backup credentials and reads the repository itself.
**Decision:** A (Falk). `scripts/backup/backup-api.mjs`, internal network only, `X-Backup-Token` compared in constant time, refuses to start without `BACKUP_API_TOKEN`.
**Why:** a break-in into the public CMS must not be able to delete or overwrite the backups. The API only offers what E8 needs; it has no delete or prune.
**Consequences:** every backup feature in the CMS is an API endpoint in the backup container first; downloads and restores (S8.2–S8.4) stream through it. `web` and `backup` both need `BACKUP_API_TOKEN`.
**Revisit when:** the backup storage supports append-only access for the app, or the backups move to a managed service with its own access control.

## D-006 Backup downloads are encrypted with a generated password, in OpenSSL's format — Status: decided 2026-11-22
**Context:** a downloaded backup (S8.2) holds everything, including users' password hashes, the MCP API key table and drafts, and ends up on a laptop, in a cloud sync or in mail.
**Options:** A) plain `.tar.gz`; B) encrypted with a password the admin chooses; C) encrypted with a password the CMS generates and shows once.
**Decision:** C (Falk): about 119 bits, six groups of four look-alike-free characters, with a copy button; the download starts only after the admin confirms they saved it. No plain download. Format: OpenSSL `enc`, AES-256-CBC with key and IV from PBKDF2-SHA256 (600 000 rounds), written by Node's crypto in the backup service, so the file opens with the stock `openssl` command.
**Why not age:** the `age` CLI takes a passphrase only from a terminal, so it can't encrypt a stream in a service.
**Consequences:** CBC has no authentication: a damaged or tampered file is noticed when gzip/tar fail, not before. S8.4 (restore from an uploaded file) must ask for the password and decrypt the same way. The password never reaches a URL or a log; it travels in the request body.
**Revisit when:** age (or another AEAD format with common tooling) can take a passphrase non-interactively, or files must be checked for tampering before they are unpacked.

## D-007 Restores from the CMS run while the site keeps running — Status: decided 2026-11-22
**Context:** S8.3 lets admins restore the whole site. The backup container may not stop or restart the web container (D-005: no Docker socket, no control over it), and the existing offline restore needs the web service stopped.
**Options:** A) swap the database file while the app runs; B) write the backup into the live database with SQLite's backup API (`sqlite3 live.db ".restore backup.db"`); C) give the backup service a way to stop and start the app.
**Decision:** B. The database runs in rollback-journal mode (`journal_mode=delete`), where the backup API writes under SQLite's own locks and other connections see the new content on their next transaction; a file swap (A) would leave the app on the old inode and break with WAL. Verified on dev: restored while `next dev` kept running, the page showed the old content at once and the CMS kept reading and writing.
**Order:** check the unpacked backup first (integrity, same migrations), then a safety backup (tag `before-restore`, no prune, kept by `--keep-tag`), then media in, then the database, then remove media the backup lacks. Anything failing before the database swap leaves the database untouched.
**Consequences:** a backup with other migrations than the live database is refused in the CMS, because the running code wouldn't match it; that case stays a server job (offline restore + `payload migrate`). Safety backups accumulate, one per restore (deduplicated, so small). If the database is ever switched to WAL, this needs re-checking.
**Revisit when:** the database moves off SQLite, to WAL mode, or the app gets a maintenance mode.

## D-008 Restores check the database structure, not the migration history — Status: decided 2026-11-22 (supersedes the compatibility rule in D-007)
**Context:** Falk downloaded a backup of his local dev setup and wanted to restore it on staging (same code version). D-007 refused it: dev uses Payload's `push` and records only `dev` in `payload_migrations`, staging records the migration names. The structures were identical (753 columns, no difference).
**Decision:** a backup fits when its tables and columns (name, type, NOT NULL) equal the live database's; the preview names the tables that differ. Before the swap the restored database takes over the live `payload_migrations` rows, so the next `payload migrate` on start sees the server's own history (a `dev` entry would stop it).
**Consequences:** dev → server works (S1.5 "content prepared before launch" can go this way). A backup from an older or newer code version is still refused; it needs both sides on one version. Defaults, indexes and foreign keys are not compared, only columns; a difference there would surface as a database error, not silently.
**Revisit when:** dev stops using `push`, or a migration changes only indexes or defaults that old data would violate.

## D-009 Servers accept only Kanidm logins; password login is the break-glass switch — Status: decided 2026-11-22
**Context:** a dev backup restored onto staging brought the local test accounts along, among them an admin, all with the password `test`, on a site with no gate in front (D-002). Until now email/password login stayed available next to Kanidm, as break-glass for a broken Kanidm setup (a wrong claim name strips everyone's roles).
**Options:** A) a setting `PASSWORD_LOGIN`, off on servers by default, on in dev; B) password login off everywhere, for good.
**Decision:** A (Falk). Off: Payload's local strategy is disabled (`disableLocalStrategy` with `enableFields`, so the schema doesn't change and switching needs no migration): login, forgot/reset password and first-user registration are refused, and the login page shows only the Kanidm button. Break-glass: someone with server access sets `PASSWORD_LOGIN=on`, recreates the container, logs in with a local admin, and switches back.
**Consequences:** accounts from a restored dev backup can't be used on a server. A server without Kanidm configured has no way in (the app logs a warning; the publisher shares the config, so it can't refuse to start). S1.4's "emergency admin can log in" now means: after switching password login on.
**Revisit when:** the CMS gets a gate in front again (D-002), or Kanidm offers its own break-glass account.

## D-010 Every database is built by migrations, also in dev — Status: decided 2026-11-22 (supersedes D-008's history rule)
**Context:** dev used Payload's `push`, servers `payload migrate`. A dev database has the right tables but only a `dev` entry in `payload_migrations`, so D-008 had a restore take over the server's history. After a dev backup was restored on staging, the server's history lagged behind its tables and the next start failed (`table pages_blocks_quote already exists`). Building from scratch also failed: the S3.7 migration converted /verein through the Local API, which queries block tables that only later migrations create.
**Options:** A) keep `push` in dev and patch histories on every restore; B) migrations everywhere, `push` only for throwaway test databases (Falk).
**Decision:** B. `push` is on only when `NODE_ENV=test`; `pnpm dev:start` runs `payload migrate` first. Every database carries its own true history, and a restore keeps the backup's (it takes the server's only for an old dev backup that has just `dev`). Content conversions that need the Local API run in `src/seed/prod.ts` after all migrations, never inside a migration. `tests/integration/migrations-match-schema.test.ts` builds a database from the migrations and compares it with the config's schema.
**Consequences:** a schema change needs `pnpm payload migrate:create <name>` and a migrate (dev:start does it) before it shows locally; forgetting the migration fails `pnpm test`. Backups move freely between dev and servers on the same code version. Existing dev databases need their history adopted once (structure check, then the migration names; see `docs/runtime-traps.md`).
**Revisit when:** Payload's push can record migration history, or the project moves off SQLite.

## D-011 Code travels through git, content stays on the server: nothing is merged — Status: decided 2026-11-23
**Context:** editors start changing content on staging while Falk keeps building features and content with Claude. The site has two kinds of state: code and schema (git) and content (the server's SQLite + media). Merging two databases is not possible without losing someone's edits, and a restored backup replaces everything written since it was taken.
**Options:** A) build content locally and copy the database up (overwrites editors' work); B) merge content between instances (no tool for it, error-prone); C) one direction per kind: code through git → CI → image → staging, content only ever written on staging itself (Falk).
**Decision:** C.
- Code and schema go through git and CI. On start the server runs the migrations and the prod seed; migrations change structure only, seeds and conversions in `src/seed/prod.ts` only add what is missing and never overwrite edited content. `pnpm release:app` tries the migrations on a copy of real data first.
- Content made with Claude is written on staging through the CMS (MCP, `docs/CLAUDE-MCP.md`), as drafts that go through the normal review, next to the editors' work. Concurrent edits are handled by the CMS (document lock, versions).
- Local work uses a copy of staging (backup → restore locally). The local database is never uploaded; demo or test content made locally stays local and is re-entered on staging if it should go live.
- Restoring a backup onto staging (also the S1.5 go-live transfer) replaces all content written since the backup: only before editors start, or after an announced edit freeze.
**Consequences:** no content merges ever. A feature that needs initial content ships it as an idempotent seed (creates only when missing) or the content is entered on staging after deploy. Claude needs a working MCP API key for staging to write content there.
**Revisit when:** content is written in more than one place on purpose (e.g. a second live instance), or a content export/import tool is added.

## D-012 The site counts its own page views, without a third-party tool — Status: decided 2026-11-26
**Context:** S5.11: the Vorstand and editors want to see visits, the most-read pages and where visitors come from, with no cookie banner, nobody identifiable and the data kept by the Verein. `docs/analytics-dsgvo-research.md` (2026-07) recommended Plausible CE.
**Options:** A) Plausible CE (ClickHouse + Postgres next to the app, own accounts); B) Umami; C) GoatCounter; D) a small counter built into the app (Falk).
**Decision:** D. A beacon in the site layout (`src/components/StatsBeacon.tsx`, no cookie, no storage) posts the path and, on the first page of a visit, the referrer to `/api/stats/hit`. The endpoint adds +1 to per-day totals (`stat-pages`: day, path, views, visits; `stat-sources`: day, kind, host, visits) and keeps nothing else: no IP, user agent, hash or ID. A visit is a page load whose referrer is not the site itself; referrers are reduced to their host and sorted into search / social / other site / direct. Bots, logged-in CMS users, Do Not Track / Global Privacy Control, previews and the 404 page are not counted. The Statistik view (`/admin/statistik`) is for every CMS user and logs in with the existing Kanidm accounts.
**Consequences:** no new service, database or login to run; counts survive in backups with the rest of the content. No unique visitors (by design: that would need a hash of IP + browser) and no countries or devices; page loads from a typed address or a bookmark each count as a visit. Anyone can send fake hits; new rows per day are capped (1000 paths, 300 sources) so the tables can't be flooded, but counts can be inflated. The static bundle doesn't count (docs/STATIC.md checklist).
**Revisit when:** someone needs unique visitors, countries, devices or funnels, or traffic grows to where one SQLite write per page view matters.

## D-013 A Kanidm gate in front of /admin and /api, at the reverse proxy — Status: decided 2026-11-26 (supersedes D-002's "a gate must live in proxy.ts")
**Context:** S2.7: the CMS login page and its API are public, so a hole in Payload or Next can be used by anyone before logging in. Only members with a Kanidm account should reach the CMS at all; the public site, its images, the page-view beacon and Claude's MCP access must stay open. Caddy runs as a container in the server's `proxy` network.
**Options:** A) oauth2-proxy + Caddy `forward_auth` (Falk); B) a gate in `src/proxy.ts` (same Next process, so a Next middleware bug bypasses it, and it can't cover `/api` because the proxy buffers bodies at 10 MB, breaking backup uploads); C) split the CMS onto its own host first (S2.9, waits on the static decision).
**Decision:** A. Caddy sends `/admin`, `/admin/*` and `/api/*` through `forward_auth` to oauth2-proxy (`gate` in `docker-compose.prod.yml`, pinned v7.15.6), except `/api/media/file/*`, `/api/stats/hit`, `/api/mcp` and `/api/mcp/*` (`deploy/Caddyfile.example`, enforced by `tests/fitness/cms-gate.test.ts`). The gate reuses the CMS's Kanidm client (extra redirect URL `/oauth2/callback`), so Kanidm's scope map (`dienst_payload`) decides who passes; PKCE S256, ES256 tokens, verified email only. The app's host port is bound to 127.0.0.1. Payload keeps its own Kanidm login behind the gate.
**Consequences:** unauthenticated requests never reach Next or Payload. Kanidm is now required on servers, and the gate won't start while Kanidm is unreachable; if the gate is down, the CMS answers 502 and the public site keeps working. Break-glass means editing Caddy (comment out `forward_auth`) plus `PASSWORD_LOGIN=on` (DEPLOY.md). Editors click "Sign in with Kanidm" once more inside the CMS (no password). Every new public `/api` path must be added to the Caddyfile and the fitness test, or it's gated. Scripts that call the public `/api` with an API key (other than MCP) need their own exception; the static publisher is unaffected (it runs its own local server).
**Revisit when:** S2.9 moves the CMS to its own host (then gate the whole host), or Payload's login should trust the gate's identity directly.

## D-014 The CMS reads the groups from Kanidm once a night, with a read-only service account — Status: decided 2026-12-25
**Context:** S2.15: the CMS learned about Kanidm groups only at sign-in. Logins renew themselves while used and AI keys never sign in, so someone removed in Kanidm kept their access until an admin also deleted the CMS account.
**Options:** A) one check per night by the CMS itself, with a service account that can read the groups (Falk); B) the same every few minutes, or asking Kanidm on every request (more load, and the CMS then depends on Kanidm being up); C) short logins and keys that expire, forcing a new sign-in (annoys everyone to catch a few); D) Kanidm or the Vereinssoftware pushes changes to the CMS (Kanidm has no webhooks; a second system to keep running).
**Decision:** A. `src/plugins/kanidmCheck/` asks hourly whether a check has succeeded since 03:00 Berlin time and runs one if not. One search returns the three groups and their people. Who is in none gets `users.kanidmAccessEndedAt`, which stops login and AI keys, and loses the roles; the next Kanidm sign-in with a CMS role lifts it. The service account is in `idm_mail_servers`, the only built-in group that reads groups, members and uuids together and can't write. Its token is read-only.
**Fail safe:** an unreachable Kanidm, a refused token, a missing group, a member the account can't see, or no members at all change nothing. So does ending three or more accounts at once if that is more than half. Admins see the reason on the start page.
**Emergency admin:** an admin account with a password never loses its admin role through the check, only its Kanidm login and keys, so `PASSWORD_LOGIN=on` always finds an admin. If such an admin is only moved to a lower group, they have to sign in again and get the lower role then.
**Consequences:** removal takes effect by the next morning, not at once (right away: also delete the CMS account, DEPLOY.md). The service account can read the names, mail addresses and groups of all Kanidm accounts. The token expires after a year and has to be renewed. A Kanidm account that is only locked or expired, but still in a group, keeps its CMS access.
**Revisit when:** Kanidm can notify other systems, removal has to work within minutes, or a custom Kanidm access profile limited to the three groups becomes easy to set up.

## D-015 crane and restic are compiled from source in our image builds — Status: decided 2026-12-25
**Context:** S2.17: a daily check reports known vulnerabilities in the published images. The ready-made crane and restic binaries, and the Alpine base of restic's image, are only rebuilt for a new release, months apart, while Go fixes security problems about monthly. Most tickets would have been about them, with nothing we could do. The hosted Renovate can't update a version and the checksums of two architectures in an `ADD --checksum` line without extra rules either.
**Options:** A) compile both from source (`tools/*/go.mod` + `go.sum`) with a pinned, current Go image; B) keep the release binaries and ignore their findings with an end date; C) take them from a distribution's packages (often older, and not pinnable on Alpine).
**Decision:** A. `go.sum` holds the checksum of every module, and Renovate updates it itself. The backup image moves from restic's Alpine image to the same Debian-based Node image as the app.
**Consequences:** no known fixable findings at the start, and a new Go is one pull request. The restic in the backup image is no longer the maker's own binary; it is the same source version, checked by `pnpm backup:test` (`backup:check` still uses the official image, so the backups are read by both). The backup image is larger (about 350 instead of 120 MB), but shares its base with the app image. The first build of each takes about a minute longer.
**Revisit when:** restic or crane rebuild their releases for Go security fixes.

## D-016 Design patterns that belong to the website only — Status: decided 2026-12-26
**Context:** S4.8: the design audit (`docs/design-audit-2026-11.md`) listed site patterns the styleguide doesn't cover. General rules go into the styleguide, site-only ones are recorded here.
**Options:** per pattern: A) adopt it into the styleguide; B) keep it on the site only; C) drop it from the site.
**Decision (Falk):** B for these:
- **Pegboard (Lochwand)** behind the workshop cards stays, although the styleguide says "keine Punkte".
- **Carousel pills with progress bar and event date blocks** stay as they are. The pills may be smaller than 44 px.
- **Corner radii** stay as they are, without a fixed scale.
- **The map** (brand green, signet as pin) stays light in dark mode too.
- **Icons:** the site uses Font Awesome only. The styleguide also allows Tabler, but one set per medium.
**Consequences:** a design review doesn't report these as deviations. Polaroids, event labels and signs, the status strip and the icon sets are styleguide rules (§10, version 2026-12.4) and are changed there.
**Revisit when:** one of these patterns is used outside the website.

## D-017 Server errors are recorded in files by the app itself — Status: decided 2026-12-26
**Context:** S6.12: errors only went to the container output, and nobody heard of them.
**Options:** A) small day files on the `db` volume, written by the app; B) a collection in the CMS database; C) an error service such as Sentry or GlitchTip, hosted or our own.
**Decision:** A, with a page in the CMS and push messages over the backups' ntfy topic (page, channel and frequency: Falk). Not B: the database can be what is broken, and its backups are kept far longer than the 14 days. Not C: personal data at another company, or one more service to run.
**How:** Next's `onRequestError`, the process events and Payload's logger lead to one place (`src/plugins/errorLog/`), which leaves out what visitors and editors cause, cleans the text (`clean.ts`), counts repeats and caps both files and messages.
**Consequences:** the files belong to one server process; two would need a shared store. Cleaning works by patterns: a plain name in an error text that isn't quoted can't be recognised. Not seen: a server that is down, and a failing migration before the start.
**Revisit when:** the site runs in more than one process, or we need alerts when the server is down.
