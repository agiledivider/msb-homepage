#!/usr/bin/env bash
# security-scan.sh — the daily security check, by hand and without writing anything.
#
#   pnpm security:scan
#
# Scans the three published images and the npm packages like
# .github/workflows/audit.yml does, then prints which tickets that check would
# open, update or close. Needs Docker and the network. Exit 1 when a scan failed;
# findings are no failure, they are in the printed plan. Guide: docs/UPDATES.md.
set -euo pipefail
cd "$(dirname "$0")/.."

TRIVY_IMAGE=aquasec/trivy:0.77.0@sha256:6c905f47039ccead7e05e9c452b9a880e02d5a410d7eb6b70fa71fd9f7f54a36 # same version as audit.yml

reports="$(mktemp -d "${TMPDIR:-/tmp}/msb-security-scan.XXXXXX")"
echo "reports: $reports"

# The named volume keeps Trivy's database between the images and between runs.
# A failed scan leaves no report; the last step notices.
for image in msb-homepage msb-publisher msb-backup; do
  docker run --rm -v "$PWD/.trivyignore.yaml:/ignore.yaml:ro" -v msb-trivy-cache:/root/.cache/trivy "$TRIVY_IMAGE" \
    image --quiet --platform linux/amd64 --image-src remote --scanners vuln --severity HIGH,CRITICAL \
    --ignore-unfixed --list-all-pkgs --ignorefile /ignore.yaml --format json \
    "ghcr.io/agiledivider/$image:latest" > "$reports/$image.json" || rm -f "$reports/$image.json"
done
# Exits 1 for findings as well as for errors, so only the report counts.
pnpm audit --prod --audit-level high --json > "$reports/pnpm-audit.json" || true

pnpm tsx scripts/vulnerability-tickets/main.ts "$reports"
