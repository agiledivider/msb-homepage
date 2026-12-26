# Updates: how we hear about them and what to do

Everything the site is built from is fixed to an exact version, so nothing changes by itself. Two helpers tell us when something newer is needed (S2.17):

| Who | What | When |
|---|---|---|
| **Renovate** (GitHub app, `renovate.json`) | opens a pull request with the newer version | Mondays; security updates at once |
| **Daily check** (`.github/workflows/audit.yml`) | opens a ticket for a known vulnerability rated high or critical, in the images published last or in the npm packages | every morning; silent when there is nothing |

Neither changes the site. A maintainer merges, then updates the server.

## A Renovate pull request

1. Wait for the checks. For a pull request CI also builds all four images and starts their programs once.
2. Green: merge. Red: read the failed check; often two things have to move together. Leave it open if you're unsure.
3. After the merge CI publishes new images. Update the server: `docker compose pull && docker compose up -d` in the site's folder.

Don't want to wait until Monday? Tick the update in the issue "Dependency Dashboard".

| Pull request | What it brings |
|---|---|
| `node` | Node and the Debian system packages, in the images and in CI. Also comes with the same version number when only Debian changed |
| `golang` | the Go our two self-built programs are compiled with, and with it Go's security fixes |
| `restic`, `go-containerregistry` | a new restic (backups) or crane (publishes the static site). For restic run `pnpm backup:test` first |
| `nginx` | the static website's server, stable line only (1.30, 1.32, not 1.31) |
| `quay.io/oauth2-proxy/oauth2-proxy` | the CMS gate. Named in `docker-compose.prod.yml`, so take the new line over into the server's compose file (same for `nginx` in `docker-compose.yml`). The daily check doesn't scan these two images |
| `pnpm` | the package manager with its checksum. Run `pnpm install` locally afterwards |
| `npm non-major`, `github actions` | collected small updates |

Not proposed on purpose (rules with reasons in `renovate.json`): zod 4 and GraphQL 17, which Payload can't use yet; a new Node major for `@types/node` and `engines`, which are raised by hand together with Node.

## Updating npm packages by hand

- `pnpm deps:check` lists what is outdated and every known vulnerability. Only a vulnerability makes it fail.
- `pnpm deps:update` raises all packages to the newest version that is old enough, still pinned exactly. Then run `pnpm gate`. It also takes a new major of `@types/node`; the gate refuses that, so set it back by hand.

Both skip zod and GraphQL completely (`updateConfig` in `pnpm-workspace.yaml`). Their small updates come from Renovate, their vulnerabilities still show up.

### New versions wait

A hijacked release is usually found within hours. So Renovate proposes an npm version after three days, and pnpm itself installs none younger than one day (`minimumReleaseAge` in `pnpm-workspace.yaml`), including packages that others bring along.

Need one sooner? Name it exactly: `pnpm add <package>@1.2.3`. pnpm then adds it to `minimumReleaseAgeExclude` in `pnpm-workspace.yaml`; commit that too, or CI refuses the lockfile with `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`. Delete the entry whenever you like once the version is a day old.

Renovate adds that entry itself for a security update, but only for the package it updates. If the fix brings along other brand-new packages (`next` does), the checks are red with the same error: start them again when the versions are a day old.

## A security ticket

There is one ticket per thing to update, and it says what to do. More findings in the same thing are added as a comment. It closes by itself once the newest images and packages are clean. That says nothing about the server, so update that too.

### Fixing a program we build

`crane` and `restic` are compiled from source in the image builds (`tools/crane`, `tools/restic`). `go.mod` names the versions, `go.sum` the checksums.

- Affected part `stdlib`: the fix is a newer Go, Renovate's `golang` pull request.
- Any other part: raise that part to the version in "Fixed in", here for restic and `golang.org/x/net`:

```bash
docker run --rm -v "$PWD/tools/restic:/w" -w /w golang:1.27.5-alpine \
  sh -c 'go get golang.org/x/net@v0.64.0 && go mod tidy'
pnpm backup:test
```

### Fixing an npm package

`pnpm why <package>` shows who brings it along. Best is a newer version of that package. If there is none, add an entry under `overrides` in `pnpm-workspace.yaml` with a comment why it is safe, then run the full gate and start the app image.

### Ignoring a finding

Only when it can't affect us, or when there is no fix and we accept the risk. Never just to close a ticket. Add it to `.trivyignore.yaml` with a reason (`statement`) and an end date (`expired_at`, at most a few months ahead). After that date it is reported again. For an npm package also add it to `auditConfig` in `pnpm-workspace.yaml`. `tests/fitness/image-supply-chain.test.ts` checks that nothing is ignored without reason and date.

## When the daily check itself fails

The run is red under Actions → audit, and no ticket is closed. Usually a download failed: start it again with "Run workflow". GitHub mails failed scheduled runs only to the person who last changed the schedule in `audit.yml`.

**GitHub switches scheduled runs off after 60 days without activity in a public repository** (GitHub docs, checked 2026-12-25). Merging Renovate's Monday proposals counts as activity. After a long pause look under Actions → audit; if it says disabled, click "Enable workflow". Renovate runs outside GitHub Actions and is not affected.

## Trying the check

`pnpm security:scan` does the same by hand (needs Docker, about a minute) and prints which tickets would be opened, updated or closed. It writes nothing; existing tickets are read from GitHub. The reports stay in the temp folder it names.

After changing `renovate.json`: `docker run --rm -v "$PWD:/r:ro" -w /r renovate/renovate renovate-config-validator --strict` (`docker pull renovate/renovate` first: an old copy doesn't know newer settings).
