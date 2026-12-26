#!/usr/bin/env bash
#
# migrate-check.sh — run this commit's migrations + prod seed on a COPY of a real
# database, exactly like the container does on start, before an image ships.
#
#   pnpm migrate:check [file]
#
# file: a CMS backup download (msb-backup-….tar.gz.enc, Backups in /admin) or a
#       plain msb.db. Default: the newest ~/Downloads/msb-backup-*.tar.gz.enc;
#       a backup that is still downloading is waited for.
#       Also settable as MIGRATE_CHECK_DB (used by `pnpm release:app`).
#
# The passphrase of an encrypted download is BACKUP_PASSPHRASE from the
# environment or .env; without one openssl asks for it. The source file is never changed;
# everything happens in a temp dir that is removed at the end.
#
# Why: on 2026-11-22 new migrations crashed the prod container in a restart
# loop and had to be repaired by hand on the server (docs/runtime-traps.md).
#
set -euo pipefail
cd "$(dirname "$0")/.."

die() { printf '\033[31merror:\033[0m %s\n' "$1" >&2; exit 1; }
step() { printf '\033[36m[migrate-check]\033[0m %s\n' "$1"; }

# Unfinished downloads: Chrome, Safari, Firefox. Taking the newest finished file
# instead would silently check an old backup (2026-12-26).
downloading() { compgen -G "$HOME/Downloads/msb-backup-*.crdownload" || compgen -G "$HOME/Downloads/msb-backup-*.download" || compgen -G "$HOME/Downloads/msb-backup-*.part"; }

SRC="${1:-${MIGRATE_CHECK_DB:-}}"
if [ -z "$SRC" ]; then
  if downloading >/dev/null; then
    step "Waiting for the download of $(basename "$(downloading | head -1)")"
    until=$((SECONDS + ${DOWNLOAD_WAIT_S:-600}))
    while downloading >/dev/null; do
      [ "$SECONDS" -lt "$until" ] || die "the download doesn't finish. If it was cancelled, delete the leftover file, or pass a path"
      sleep 1
    done
  fi
  # by name, not by file date: the name holds the time the backup was made
  SRC="$(ls "$HOME"/Downloads/msb-backup-*.tar.gz.enc 2>/dev/null | sort | tail -1 || true)"
  [ -n "$SRC" ] || die "no database to check against. Download a backup in /admin → Backups
       (it lands in ~/Downloads), or pass a path: pnpm migrate:check path/to/msb.db"
fi
[ -f "$SRC" ] || die "not a file: $SRC"

TMP="$(mktemp -d "${TMPDIR:-/tmp}/msb-migrate-check.XXXXXX")"
trap 'rm -rf "$TMP"' EXIT
DB="$TMP/msb.db"

case "$SRC" in
  *.enc)
    step "Decrypting $(basename "$SRC") ($(date -r "$SRC" '+%Y-%m-%d %H:%M'))"
    # Node reads .env like the app does (quotes, special characters); the environment wins.
    PASSPHRASE="$(node --env-file-if-exists=.env -e 'process.stdout.write(process.env.BACKUP_PASSPHRASE ?? "")' 2>/dev/null)"
    PASS_ARG=()
    [ -n "$PASSPHRASE" ] && PASS_ARG=(-pass env:BACKUP_PASSPHRASE)
    BACKUP_PASSPHRASE="$PASSPHRASE" openssl enc -d -aes-256-cbc -pbkdf2 -iter 600000 -md sha256 ${PASS_ARG[@]+"${PASS_ARG[@]}"} \
      -in "$SRC" -out "$TMP/b.tar.gz" || die "could not decrypt (wrong passphrase?)"
    tar -xzf "$TMP/b.tar.gz" -C "$TMP" work/db/msb.db || die "no work/db/msb.db in the backup"
    mv "$TMP/work/db/msb.db" "$DB"
    ;;
  *)
    step "Copying $SRC"
    sqlite3 "$SRC" ".backup '$DB'" || die "could not read $SRC as SQLite"
    ;;
esac

applied() { sqlite3 "$DB" "select count(*) from payload_migrations where batch > 0;" 2>/dev/null || echo 0; }
before="$(applied)"
newest="$(sqlite3 "$DB" "select name from payload_migrations order by name desc limit 1;" 2>/dev/null || echo none)"
step "Database has $before migrations, newest: $newest"

mkdir -p "$TMP/media"
export DATABASE_URI="file:$DB" MEDIA_DIR="$TMP/media"
export PAYLOAD_SECRET="${PAYLOAD_SECRET:-migrate-check-only}"
unset INIT_ADMIN_EMAIL INIT_ADMIN_PASSWORD

step "payload migrate"
pnpm -s payload migrate >"$TMP/migrate.log" 2>&1 || { cat "$TMP/migrate.log"; die "migrations FAILED on this database — don't release"; }
grep -qi "error" "$TMP/migrate.log" && { cat "$TMP/migrate.log"; die "migrate logged an error — don't release"; }

step "prod seed (src/seed/prod.ts)"
pnpm -s payload run src/seed/prod.ts >"$TMP/seed.log" 2>&1 || { cat "$TMP/seed.log"; die "prod seed FAILED on this database — don't release"; }

after="$(applied)"
step "OK — $((after - before)) new migration(s) applied cleanly, prod seed ran"
