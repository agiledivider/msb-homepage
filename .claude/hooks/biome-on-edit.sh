#!/usr/bin/env bash
# Claude Code hook after each edit (S6.4): Biome formats the file and applies its safe fixes.
# What remains goes back to Claude (exit 2), so it is fixed now and not at the commit.
set -uo pipefail
command -v jq >/dev/null 2>&1 || exit 0

file=$(jq -r '.tool_input.file_path // empty')
cd "${CLAUDE_PROJECT_DIR:-.}" || exit 0
[[ -f $file && $file == "$PWD"/* && -x node_modules/.bin/biome ]] || exit 0

# biome.jsonc decides which files count; for all others there is nothing to do.
if ! out=$(node_modules/.bin/biome check --write --error-on-warnings \
  --no-errors-on-unmatched --files-ignore-unknown=true "$file" 2>&1); then
  printf 'Biome found problems in %s, fix them before moving on:\n%s\n' "$file" "$(tail -n 60 <<<"$out")" >&2
  exit 2
fi
