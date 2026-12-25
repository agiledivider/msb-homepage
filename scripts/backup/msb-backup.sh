#!/bin/sh
# msb-backup — nightly off-server backup of the CMS database and uploaded media.
#
# Runs in the `backup` service of docker-compose.prod.yml (Dockerfile.backup).
# restic does the storage: encrypted, deduplicated, any restic backend
# (S3, Backblaze B2, SFTP / Hetzner Storage Box, a REST server, a local path).
#
#   msb-backup schedule              default: back up every day at $BACKUP_AT
#   msb-backup backup                one backup now
#   msb-backup snapshots             list the backups in the repository
#   msb-backup restore [ID] [--apply] [--overwrite]
#                                    restore snapshot ID (default: latest);
#                                    without --apply it only shows the plan.
#                                    Offline: stop the web service first.
#   msb-backup inspect ID            JSON for the CMS restore preview (S8.3)
#   msb-backup restore-live ID       restore while the site runs (S8.3; the
#                                    CMS starts it): safety backup first, then
#                                    media, then the database via SQLite's
#                                    backup API, which is safe with the app open
#   msb-backup stage-upload UPLOAD   check and unpack an uploaded, already
#                                    decrypted backup (S8.4); prints the preview
#   msb-backup restore-upload UPLOAD restore it like restore-live (S8.4)
#   msb-backup restore-file FILE [--apply] [--overwrite]
#                                    a file downloaded from /admin/backups onto
#                                    a fresh server, without any repository (B1);
#                                    dry run without --apply. Password: prompt
#                                    (run -it) or BACKUP_FILE_PASSWORD
#
# Volumes (mounted by compose):
#   /volumes/db     the app's `db` volume     (msb.db)
#   /volumes/media  the app's `media` volume  (uploads)
#
# Env:
#   RESTIC_REPOSITORY, RESTIC_PASSWORD   required (plus the backend's own
#                                        credentials, e.g. AWS_ACCESS_KEY_ID)
#   BACKUP_AT        daily time, HH:MM in $TZ          (default 03:30)
#   BACKUP_KEEP      restic forget policy              (default 7 daily, 4 weekly, 12 monthly)
#   BACKUP_PING_URL  optional healthchecks-style URL: pinged at start (/start),
#                    on success, and on failure (/fail). Also notices a backup
#                    that never runs (container down), which ntfy can't.
#   BACKUP_NTFY_URL  optional ntfy topic URL (https://ntfy.sh/<secret topic> or
#                    your own server): a push message when a backup or restore
#                    fails, and when a restore replaced the site
#   BACKUP_NTFY_TOKEN  optional ntfy access token for a protected topic
#   BACKUP_NTFY_TITLE  message title (default "Homepage-Backup"), e.g. to name
#                    the server: "Homepage-Backup (staging)"
#   BACKUP_API_TOKEN required by `schedule`: it also starts the internal API the
#                    CMS uses to list backups (backup-api.mjs, port $BACKUP_API_PORT)
set -eu

DB_DIR=/volumes/db
MEDIA_DIR=/volumes/media
DB_FILE=msb.db
WORK=/work
BACKUP_AT="${BACKUP_AT:-03:30}"
BACKUP_KEEP="${BACKUP_KEEP:---keep-daily 7 --keep-weekly 4 --keep-monthly 12}"
BACKUP_PING_URL="${BACKUP_PING_URL:-}"
BACKUP_NTFY_URL="${BACKUP_NTFY_URL:-}"
BACKUP_NTFY_TITLE="${BACKUP_NTFY_TITLE:-Homepage-Backup}"
BACKUP_STATUS_FILE="${BACKUP_STATUS_FILE:-$WORK/last-run.json}"
BACKUP_LOCK_DIR="${BACKUP_LOCK_DIR:-$WORK/backup.lock}"
RESTORE_STATUS_FILE="${RESTORE_STATUS_FILE:-$WORK/last-restore.json}"
UPLOAD_DIR="${UPLOAD_DIR:-$WORK/uploads}"
export BACKUP_STATUS_FILE BACKUP_LOCK_DIR RESTORE_STATUS_FILE UPLOAD_DIR
# Who started this backup (set by the API for a backup started in the CMS,
# S8.5); empty for the nightly run. Kept to email-like characters: it goes into JSON.
BACKUP_BY=$(printf '%s' "${BACKUP_BY:-}" | tr -cd 'A-Za-z0-9@._+-' | cut -c1-120)

log() { printf '%s [backup] %s\n' "$(date '+%Y-%m-%d %H:%M:%S')" "$*"; }
die() { log "ERROR: $*" >&2; exit 1; }

# Fail fast, listing every missing setting at once.
require_config() {
  missing=''
  [ -n "${RESTIC_REPOSITORY:-}" ] || missing="$missing RESTIC_REPOSITORY"
  [ -n "${RESTIC_PASSWORD:-}" ] || missing="$missing RESTIC_PASSWORD"
  if ! printf '%s' "$BACKUP_AT" | grep -Eq '^([01][0-9]|2[0-3]):[0-5][0-9]$'; then
    missing="$missing BACKUP_AT(HH:MM, got '$BACKUP_AT')"
  fi
  [ -z "$missing" ] || die "missing or invalid settings:$missing"
}

# Record the last run for the CMS backups view (read by backup-api.mjs).
# Written atomically; it lives in the container, so it's gone after a restart
# and the CMS then shows the last run as unknown.
json_or_null() { if [ -n "$1" ]; then printf '"%s"' "$1"; else printf null; fi; } # only for safe characters
by_json() { json_or_null "$BACKUP_BY"; }

record_run() { # record_run ok|failed
  printf '{"status":"%s","at":"%s","by":%s}\n' "$1" "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(by_json)" >"$BACKUP_STATUS_FILE.tmp" &&
    mv "$BACKUP_STATUS_FILE.tmp" "$BACKUP_STATUS_FILE" || log "could not record the run status (ignored)"
}

# One backup at a time, nightly or started in the CMS: mkdir is atomic. The
# lock names its holder's pid, so a lock left by a killed run is taken over.
take_lock() { # take_lock <pid> [backup|restore] [snapshot]
  if ! mkdir "$BACKUP_LOCK_DIR" 2>/dev/null; then
    holder=$(cat "$BACKUP_LOCK_DIR/pid" 2>/dev/null || true)
    if [ -n "$holder" ] && kill -0 "$holder" 2>/dev/null; then return 1; fi
    [ -n "$holder" ] || { sleep 1; [ -s "$BACKUP_LOCK_DIR/pid" ] && return 1; } # its holder is still writing it
    log "taking over a lock left by a backup that no longer runs"
    rm -rf "$BACKUP_LOCK_DIR"
    mkdir "$BACKUP_LOCK_DIR" 2>/dev/null || return 1
  fi
  printf '{"startedAt":"%s","by":%s,"kind":"%s","snapshot":%s}\n' "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(by_json)" \
    "${2:-backup}" "$(json_or_null "${3:-}")" >"$BACKUP_LOCK_DIR/info.json"
  echo "$1" >"$BACKUP_LOCK_DIR/pid"
}
drop_lock() { rm -rf "$BACKUP_LOCK_DIR"; }

# notify <priority: high|default> <tags> <message>: an ntfy push (if set up).
# Never fails or holds up the backup. The token goes to curl on stdin, not argv.
notify() {
  [ -n "$BACKUP_NTFY_URL" ] || return 0
  printf 'Authorization: Bearer %s\n' "${BACKUP_NTFY_TOKEN:-}" |
    curl -fsS -m 10 --retry 2 -o /dev/null \
      -H "Title: $BACKUP_NTFY_TITLE" -H "Priority: $1" -H "Tags: $2" \
      $([ -n "${BACKUP_NTFY_TOKEN:-}" ] && echo '-H @-') \
      --data-binary "$3" "$BACKUP_NTFY_URL" || log "ntfy message failed (ignored)"
}

ping() { # ping <suffix>; never fails the backup, never hangs
  [ -n "$BACKUP_PING_URL" ] || return 0
  curl -fsS -m 10 --retry 3 -o /dev/null "${BACKUP_PING_URL}$1" || log "ping ${1:-success} failed (ignored)"
}

# Create the repository on first use; afterwards this only proves access.
ensure_repo() {
  if ! restic cat config >/dev/null 2>&1; then
    log "repository not initialised yet, creating it"
    restic init >/dev/null || die "cannot open or create the restic repository (check RESTIC_REPOSITORY and credentials)"
  fi
}

do_backup() {
  [ -f "$DB_DIR/$DB_FILE" ] || die "no database at $DB_DIR/$DB_FILE"
  rm -rf "$WORK/db" && mkdir -p "$WORK/db"

  # Online, consistent copy: sqlite's backup API, safe while the app runs.
  sqlite3 "$DB_DIR/$DB_FILE" ".backup '$WORK/db/$DB_FILE'"
  check=$(sqlite3 "$WORK/db/$DB_FILE" 'PRAGMA integrity_check;')
  [ "$check" = ok ] || die "database snapshot failed the integrity check: $check"

  restic unlock >/dev/null 2>&1 || true # only removes stale locks
  restic backup --host msb-homepage --tag msb ${BACKUP_EXTRA_TAG:+--tag "$BACKUP_EXTRA_TAG"} "$WORK/db" "$MEDIA_DIR"
  # A safety backup before a restore (S8.3) skips this: its cleanup could
  # remove the very backup that is being restored.
  if [ -z "${BACKUP_SKIP_FORGET:-}" ]; then
    # Pruning needs the repository to itself; a download from the CMS (S8.2)
    # holds a read lock while it streams, so wait for it instead of failing.
    # Safety backups (tag before-restore) are kept, so every restore can be undone.
    # shellcheck disable=SC2086  # BACKUP_KEEP is a list of flags
    restic forget --retry-lock 2h --host msb-homepage --tag msb --keep-tag before-restore $BACKUP_KEEP --prune
    restic check --retry-lock 2h
  fi
  rm -rf "$WORK/db"
}

run_backup() {
  # The lock names a process that lives exactly as long as this backup.
  "$0" backup-locked &
  wait $!
}

backup_locked() {
  take_lock $$ || { log "a backup is already running; not starting another"; exit 75; }
  trap drop_lock EXIT
  log "backup started${BACKUP_BY:+ by $BACKUP_BY}"
  ping /start
  # A separate process: `set -e` does not apply inside an `if` condition.
  if "$0" backup-once; then
    log "backup finished"
    record_run ok
    ping ''
  else
    log "BACKUP FAILED"
    record_run failed
    ping /fail
    notify high warning "Die Sicherung ist fehlgeschlagen${BACKUP_BY:+ (gestartet von $BACKUP_BY)}. Details: docker compose logs backup"
    exit 1
  fi
}

schedule() {
  [ -n "${BACKUP_API_TOKEN:-}" ] || die "missing setting: BACKUP_API_TOKEN (the CMS backups view needs it)"
  drop_lock # nothing can be running when the container starts
  rm -rf "$UPLOAD_DIR" # nor waiting: uploads are only kept for one restore
  node /usr/local/lib/msb/backup-api.mjs &
  api=$!
  trap 'log "stopping"; kill $api 2>/dev/null; exit 0' TERM INT
  log "daily backup at $BACKUP_AT ($TZ); repository ok"
  last=''
  while :; do
    now=$(date +%H:%M) today=$(date +%F)
    if [ "$now" = "$BACKUP_AT" ] && [ "$last" != "$today" ]; then
      last=$today
      run_backup || true # a failed night must not stop the next one
    fi
    sleep 20 &
    wait $! || true
  done
}

restore() {
  id=latest apply=0 overwrite=0
  for arg in "$@"; do
    case "$arg" in
      --apply) apply=1 ;;
      --overwrite) overwrite=1 ;;
      -*) die "unknown option $arg" ;;
      *) id=$arg ;;
    esac
  done

  # The filters pick our newest snapshot for `latest`. With an explicit ID they
  # mean nothing, and restic ≥ 0.19 fails on the combination.
  filters='--host msb-homepage --tag msb'
  [ "$id" = latest ] || filters=''
  # shellcheck disable=SC2086  # $filters is a list of flags
  restic snapshots $filters "$id" >/dev/null 2>&1 || die "no snapshot '$id' (see: msb-backup snapshots)"
  # shellcheck disable=SC2086
  restic snapshots $filters "$id"

  has_db=0 has_media=0
  [ -f "$DB_DIR/$DB_FILE" ] && has_db=1
  [ -n "$(ls -A "$MEDIA_DIR" 2>/dev/null)" ] && has_media=1
  if [ $((has_db + has_media)) -gt 0 ] && [ $overwrite -eq 0 ]; then
    die "the volumes are not empty (database: $has_db, media: $has_media). Add --overwrite to replace them; the current database is kept as $DB_FILE.before-restore-<time>."
  fi

  if [ $apply -eq 0 ]; then
    log "plan: restore snapshot '$id' into $DB_DIR and $MEDIA_DIR (overwrite: $overwrite)"
    log "nothing changed. Stop the web service, then re-run with --apply."
    return 0
  fi

  tmp="$WORK/restore"
  rm -rf "$tmp" && mkdir -p "$tmp"
  # shellcheck disable=SC2086
  restic restore "$id" $filters --target "$tmp"
  restored_db="$tmp$WORK/db/$DB_FILE"
  [ -f "$restored_db" ] || die "snapshot has no database"
  check=$(sqlite3 "$restored_db" 'PRAGMA integrity_check;')
  [ "$check" = ok ] || die "restored database failed the integrity check: $check"

  if [ $has_db -eq 1 ]; then
    keep="$DB_DIR/$DB_FILE.before-restore-$(date +%Y%m%d-%H%M%S)"
    mv "$DB_DIR/$DB_FILE" "$keep"
    log "previous database kept as $keep"
  fi
  # Copy, then rename: the app never sees a half-written database.
  cp "$restored_db" "$DB_DIR/.$DB_FILE.restoring"
  mv "$DB_DIR/.$DB_FILE.restoring" "$DB_DIR/$DB_FILE"
  if [ -d "$tmp$MEDIA_DIR" ]; then
    cp -a "$tmp$MEDIA_DIR/." "$MEDIA_DIR/"
  fi
  rm -rf "$tmp"
  log "restored snapshot '$id'. Start the web service again."
}

# --- Restore a downloaded backup file onto a fresh server (B1) -------------
# For when the server *and* the backup storage are gone and only a file from
# /admin/backups → "Herunterladen" is left. Needs no restic repository, no
# running site and no live database: it fills empty volumes, and the first
# start of the web service (`payload migrate`) brings the schema up to date.
# Same rails as `restore`: a dry run unless --apply, refuses non-empty volumes
# unless --overwrite (the old database is then kept). The file's password comes
# from BACKUP_FILE_PASSWORD or a prompt (docker compose run -it), never argv.
restore_file() {
  file='' apply=0 overwrite=0
  for arg in "$@"; do
    case "$arg" in
      --apply) apply=1 ;;
      --overwrite) overwrite=1 ;;
      -*) die "unknown option $arg" ;;
      *) file=$arg ;;
    esac
  done
  [ -n "$file" ] || die "usage: restore-file <backup file> [--apply] [--overwrite]"
  [ -f "$file" ] || die "no file at $file (mount it into the container, see DEPLOY.md)"
  # The file name ends in the backup's id (msb-backup-<time>-<id>.tar.gz.enc).
  id=$(basename "$file" | sed -n 's/.*-\([0-9a-f]\{8,64\}\)\.tar\.gz\.enc$/\1/p')
  [ -n "$id" ] || id=$(head -c 8 /dev/urandom | od -An -tx1 | tr -d ' \n')

  has_db=0 has_media=0
  [ -f "$DB_DIR/$DB_FILE" ] && has_db=1
  [ -n "$(ls -A "$MEDIA_DIR" 2>/dev/null)" ] && has_media=1
  if [ $((has_db + has_media)) -gt 0 ] && [ $overwrite -eq 0 ]; then
    die "the volumes are not empty (database: $has_db, media: $has_media). On a running site use /admin/backups → \"Aus einer Backup-Datei wiederherstellen\"; or add --overwrite (the current database is kept as $DB_FILE.before-restore-<time>)."
  fi

  pass=${BACKUP_FILE_PASSWORD:-}
  if [ -z "$pass" ]; then
    [ -r /dev/tty ] || die "no password: set BACKUP_FILE_PASSWORD or run with -it to be asked"
    printf 'Password of %s: ' "$(basename "$file")" >/dev/tty
    stty -echo </dev/tty 2>/dev/null || true
    read -r pass </dev/tty || true
    stty echo </dev/tty 2>/dev/null || true
    printf '\n' >/dev/tty
  fi
  [ -n "$pass" ] || die "no password given"

  mkdir -p "$UPLOAD_DIR"
  rm -rf "${UPLOAD_DIR:?}/$id" "$UPLOAD_DIR/$id.tar.gz"
  trap 'rm -rf "${UPLOAD_DIR:?}/$id" "$UPLOAD_DIR/$id.tar.gz"' EXIT
  # Same decryption as the admin upload (backup-api.mjs). The password goes in
  # through the environment of this one node process only.
  result=$(MSB_FILE="$file" MSB_OUT="$UPLOAD_DIR/$id.tar.gz" MSB_PASS="$pass" node --input-type=module -e "
    const { decryptFile } = await import('/usr/local/lib/msb/backup-api.mjs')
    process.stdout.write(await decryptFile(process.env.MSB_FILE, process.env.MSB_OUT, process.env.MSB_PASS))") ||
    die "could not decrypt $file"
  unset pass
  case "$result" in
    ok) ;;
    wrong-password) die "wrong password, or the file is damaged" ;;
    not-a-backup) die "$file is not a backup downloaded from /admin/backups" ;;
    *) die "could not decrypt $file ($result)" ;;
  esac
  # Same archive check as an upload: only plain files below work/db and volumes/media.
  rc=0
  # (unpack only: stage-upload's preview opens the live database, and sqlite3
  # would create an empty msb.db there, so --apply would then see "not empty")
  "$0" unpack-upload "$id" || rc=$?
  case $rc in
    0) ;;
    3) die "the decrypted file is not a readable archive (damaged download?)" ;;
    4) die "the archive is not one of our backups (unexpected paths or no database)" ;;
    *) die "checking the archive failed ($rc)" ;;
  esac
  src="$UPLOAD_DIR/$id"
  db="$src$WORK/db/$DB_FILE"
  [ "$(sqlite3 "$db" 'PRAGMA integrity_check;')" = ok ] || die "the database in the backup is damaged; nothing changed"
  files=$(find "$src$MEDIA_DIR" -type f 2>/dev/null | wc -l | tr -d ' ')
  log "backup $id: $(counts_json "$db"), $files media files"
  # The schema version the backup was made with. Restore with an app image at
  # least this new (normally: latest); its first start migrates the rest.
  migration=$(sqlite3 "$db" "select name from payload_migrations where name <> 'dev' order by name desc limit 1;" 2>/dev/null || true)
  log "newest migration in the backup: ${migration:-none (a dev backup)}. Use an app image at least this new (latest is)."

  if [ $apply -eq 0 ]; then
    log "plan: put this backup into $DB_DIR and $MEDIA_DIR (overwrite: $overwrite)"
    log "nothing changed. Re-run with --apply, before the first start of the web service."
    return 0
  fi

  if [ $has_db -eq 1 ]; then
    keep="$DB_DIR/$DB_FILE.before-restore-$(date +%Y%m%d-%H%M%S)"
    mv "$DB_DIR/$DB_FILE" "$keep"
    log "previous database kept as $keep"
  fi
  # Media first, then the database via copy + rename: never a half-written DB.
  if [ -d "$src$MEDIA_DIR" ]; then
    cp -a "$src$MEDIA_DIR/." "$MEDIA_DIR/"
  fi
  cp "$db" "$DB_DIR/.$DB_FILE.restoring"
  mv "$DB_DIR/.$DB_FILE.restoring" "$DB_DIR/$DB_FILE"
  log "restored backup file $id. Now start the stack: docker compose -f docker-compose.prod.yml up -d"
}

# --- Restore while the site runs (S8.3) ------------------------------------

# Content counts of a database, as JSON: what the restore preview shows.
counts_json() { # counts_json <db>
  out=''
  for t in pages blog events media users; do
    n=$(sqlite3 "$1" "select count(*) from $t;" 2>/dev/null || true)
    out="$out${out:+,}\"$t\":${n:-null}"
  done
  printf '{%s}' "$out"
}
# A database's structure, one line per column: "table.column:type:notnull".
# A backup fits the running code when this is the same as the live database's.
# Deliberately not the migration history: a dev database (Payload `push`) only
# records "dev" there, yet has exactly the structure the migrations build.
schema() {
  sqlite3 "$1" "select m.name || '.' || p.name || ':' || p.type || ':' || p.\"notnull\"
    from sqlite_master m join pragma_table_info(m.name) p
    where m.type = 'table' and m.name not like 'sqlite_%' order by 1;" 2>/dev/null || true
}
# Tables whose structure differs between two databases, as a JSON array (at most 10).
schema_diff_json() { # schema_diff_json <db a> <db b>
  schema "$1" | sort >"$WORK/.schema-a.$$"
  schema "$2" | sort >"$WORK/.schema-b.$$"
  # comm -3: lines in only one of them. (Not diff: BusyBox's prints the unified format.)
  tables=$(comm -3 "$WORK/.schema-a.$$" "$WORK/.schema-b.$$" | tr -d '\t' | cut -d. -f1 |
    grep -E '^[A-Za-z0-9_]+$' | sort -u | head -10)
  rm -f "$WORK/.schema-a.$$" "$WORK/.schema-b.$$"
  printf '['
  first=1
  for t in $tables; do
    [ $first -eq 1 ] || printf ','
    printf '"%s"' "$t"
    first=0
  done
  printf ']'
}
valid_id() { printf '%s' "$1" | grep -Eq '^[0-9a-f]{8,64}$' || die "invalid snapshot id '$1'"; }

# The restore preview: a backup's database and file count next to the live site's.
preview_json() { # preview_json <backup db> <backup media file count>
  integrity=$(sqlite3 "$1" 'PRAGMA integrity_check;' 2>/dev/null || true)
  differences=$(schema_diff_json "$1" "$DB_DIR/$DB_FILE")
  compatible=false
  [ "$differences" = '[]' ] && compatible=true
  live_files=$(find "$MEDIA_DIR" -type f | wc -l | tr -d ' ')
  printf '{"integrity":"%s","compatible":%s,"differences":%s,"backup":{"counts":%s,"mediaFiles":%s},"live":{"counts":%s,"mediaFiles":%s}}\n' \
    "$([ "$integrity" = ok ] && echo ok || echo damaged)" "$compatible" "$differences" \
    "$(counts_json "$1")" "${2:-0}" "$(counts_json "$DB_DIR/$DB_FILE")" "${live_files:-0}"
}

inspect() {
  id=$1
  valid_id "$id"
  tmp="$WORK/inspect-$$"
  rm -rf "$tmp" && mkdir -p "$tmp"
  trap 'rm -rf "$tmp"' EXIT
  restic dump "$id" "$WORK/db/$DB_FILE" >"$tmp/$DB_FILE" || die "snapshot $id has no database"
  preview_json "$tmp/$DB_FILE" "$(restic ls --json --recursive "$id" "$MEDIA_DIR" | grep -c '"type":"file"' || true)"
}

# An uploaded backup (S8.4), already decrypted by the API to $UPLOAD_DIR/ID.tar.gz.
# Exit 3: not a readable .tar.gz (wrong password or damaged file);
# exit 4: readable, but not one of our backups. Nothing is unpacked then.
unpack_upload() { # check and unpack $UPLOAD_DIR/ID.tar.gz; exit 3/4 as below
  id=$1
  valid_id "$id"
  archive="$UPLOAD_DIR/$id.tar.gz" dir="$UPLOAD_DIR/$id"
  [ -f "$archive" ] || die "no uploaded archive $id"
  tar -tzf "$archive" >"$archive.list" 2>/dev/null || { rm -f "$archive" "$archive.list"; exit 3; }
  # Only plain files and directories, only below work/db/ and volumes/media/,
  # no "..": a crafted archive must not write anywhere else (or via a link).
  types=$(tar -tvzf "$archive" | cut -c1 | sort -u | tr -d '\n')
  if ! printf '%s' "$types" | grep -Eq '^[-d]+$' ||
    sed 's|^\./||; s|^/||' "$archive.list" | grep -Evq '^(work/?|work/db/?|work/db/[^/]+|volumes/?|volumes/media/?|volumes/media/.+)$' ||
    grep -Eq '(^|/)\.\.(/|$)' "$archive.list"; then
    rm -f "$archive" "$archive.list"
    exit 4
  fi
  rm -rf "$dir" && mkdir -p "$dir"
  tar -xzf "$archive" -C "$dir" || { rm -rf "$dir" "$archive" "$archive.list"; exit 3; }
  rm -f "$archive" "$archive.list"
  [ -f "$dir$WORK/db/$DB_FILE" ] || { rm -rf "$dir"; exit 4; }
}
stage_upload() {
  unpack_upload "$1"
  dir="$UPLOAD_DIR/$1"
  preview_json "$dir$WORK/db/$DB_FILE" "$(find "$dir$MEDIA_DIR" -type f 2>/dev/null | wc -l | tr -d ' ')"
}

record_restore() { # record_restore ok|failed <snapshot or upload id> <safety snapshot or ""> <code> <message>
  printf '{"status":"%s","at":"%s","by":%s,"source":"%s","snapshot":"%s","safety":%s,"code":"%s","message":"%s"}\n' "$1" \
    "$(date -u +%Y-%m-%dT%H:%M:%SZ)" "$(by_json)" "${RESTORE_SOURCE:-backup}" "$2" "$(json_or_null "$3")" "$4" "$5" \
    >"$RESTORE_STATUS_FILE.tmp" &&
    mv "$RESTORE_STATUS_FILE.tmp" "$RESTORE_STATUS_FILE" || log "could not record the restore status (ignored)"
}

restore_live() {
  id=$1 safety=''
  valid_id "$id"
  take_lock $$ restore "$id" || { log "a backup or restore is already running; not restoring"; exit 75; }
  tmp="$WORK/restore-live"
  trap 'rm -rf "$tmp"; drop_lock' EXIT
  log "restore of $id started${BACKUP_BY:+ by $BACKUP_BY}"
  rm -rf "$tmp" && mkdir -p "$tmp"
  restic restore "$id" --target "$tmp" >/dev/null || abort unreadable "the backup could not be read; nothing changed"
  apply_restore "$tmp"
}

restore_upload() {
  id=$1 safety=''
  valid_id "$id"
  RESTORE_SOURCE=upload
  tmp="$UPLOAD_DIR/$id"
  [ -d "$tmp" ] || die "no checked upload $id (upload and check it first)"
  take_lock $$ restore "$id" || { log "a backup or restore is already running; not restoring"; exit 75; }
  trap 'rm -rf "$tmp"; drop_lock' EXIT # the upload is used once, whatever happens
  log "restore of uploaded backup $id started${BACKUP_BY:+ by $BACKUP_BY}"
  apply_restore "$tmp"
}

abort() { # abort <code> <message>
  log "RESTORE FAILED: $2"
  record_restore failed "$id" "$safety" "$1" "$2"
  notify high warning "Wiederherstellung von $id fehlgeschlagen${BACKUP_BY:+ (gestartet von $BACKUP_BY)}: $2"
  exit 1
}

# The restore itself, from a directory laid out like the backup ($tmp/work/db,
# $tmp/volumes/media): check, safety backup, media, database, leftover media.
apply_restore() {
  tmp=$1

  # 1. Check what is about to go live. Nothing has changed yet.
  db="$tmp$WORK/db/$DB_FILE"
  [ -f "$db" ] || abort no-database "the backup has no database; nothing changed"
  [ "$(sqlite3 "$db" 'PRAGMA integrity_check;')" = ok ] || abort damaged "the database in the backup is damaged; nothing changed"
  [ -n "$(schema "$db")" ] || abort damaged "the backup's database structure could not be read; nothing changed"
  [ "$(schema "$db")" = "$(schema "$DB_DIR/$DB_FILE")" ] ||
    abort other-version "the backup's database structure differs from the live one (another version of the site); nothing changed"
  # Same structure. Every database is built by migrations since D-010, so a
  # backup normally brings its own, correct migration history and keeps it.
  # Only an old dev backup (Payload `push`, history is just "dev") takes over
  # the live history, so the next `payload migrate` on start sees what it expects.
  if [ "$(sqlite3 "$db" "select count(*) from payload_migrations where name <> 'dev';" 2>/dev/null)" = 0 ] &&
    sqlite3 "$DB_DIR/$DB_FILE" "select 1 from payload_migrations limit 1;" >/dev/null 2>&1; then
    sqlite3 "$db" "ATTACH '$DB_DIR/$DB_FILE' AS live;
      DELETE FROM main.payload_migrations; INSERT INTO main.payload_migrations SELECT * FROM live.payload_migrations;" ||
      abort damaged "the backup's migration history could not be aligned; nothing changed"
  fi

  # 2. A safety backup of the current state, so this restore can be undone.
  BACKUP_EXTRA_TAG=before-restore BACKUP_SKIP_FORGET=1 "$0" backup-once || abort safety-failed "the safety backup failed; nothing changed"
  safety=$(restic snapshots --json --latest 1 --host msb-homepage --tag before-restore |
    grep -o '"short_id":"[0-9a-f]*"' | head -1 | cut -d'"' -f4)
  log "safety backup $safety taken"

  # 3. Media in first: files the restored database points to must exist when it goes live.
  if [ -d "$tmp$MEDIA_DIR" ]; then
    cp -a "$tmp$MEDIA_DIR/." "$MEDIA_DIR/" || abort media-failed "copying the media failed; the database is unchanged (safety backup $safety)"
  fi

  # 4. The database, via SQLite's backup API: atomic, and safe while the app has it open.
  sqlite3 "$DB_DIR/$DB_FILE" ".timeout 60000" ".restore '$db'" ||
    abort database-failed "replacing the database failed; it is unchanged (safety backup $safety)"

  # 5. Only now remove media the backup doesn't have (uploaded after it was taken).
  if [ -d "$tmp$MEDIA_DIR" ]; then
    (cd "$tmp$MEDIA_DIR" && find . -type f | sort) >"$tmp/want"
    (cd "$MEDIA_DIR" && find . -type f | sort) >"$tmp/have"
    comm -13 "$tmp/want" "$tmp/have" | while IFS= read -r f; do rm -f "$MEDIA_DIR/$f"; done
  fi

  record_restore ok "$id" "$safety" restored "restored"
  notify default rewind "Die Website wurde auf die Sicherung $id zurückgesetzt${BACKUP_BY:+ von $BACKUP_BY}. Rückgängig: Sicherung $safety (\"vor Wiederherstellung\")."
  log "restore of $id finished (safety backup $safety)"
}

cmd="${1:-schedule}"
[ $# -gt 0 ] && shift
case "$cmd" in
  schedule) require_config; ensure_repo; schedule ;;
  backup) require_config; ensure_repo; run_backup ;;
  backup-locked) backup_locked ;; # internal, called by run_backup
  backup-once) do_backup ;; # internal, called by backup_locked
  snapshots) require_config; restic snapshots --host msb-homepage --tag msb ;;
  restore) require_config; restore "$@" ;;
  restore-file) restore_file "$@" ;; # no restic needed: a downloaded file onto a fresh server
  inspect) require_config; inspect "${1:-}" ;;
  restore-live) require_config; restore_live "${1:-}" ;;
  stage-upload) stage_upload "${1:-}" ;;
  unpack-upload) unpack_upload "${1:-}" ;; # internal, called by restore-file
  restore-upload) require_config; restore_upload "${1:-}" ;;
  *) die "unknown command '$cmd' (schedule | backup | snapshots | restore | restore-file | inspect | restore-live | stage-upload | restore-upload)" ;;
esac
