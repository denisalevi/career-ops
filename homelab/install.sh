#!/bin/sh
# Copies the homelab nightly kit and readers from homelab/ (tracked) into local/
# (git-ignored, where they run). Never touches nightly.config.json, portals.yml or any
# other user file. Existing files in local/ are kept unless --update is given; then
# they are replaced and the old copy is saved as <file>.bak-YYYYMMDD.
#   sh homelab/install.sh            first install (keeps what is already there)
#   sh homelab/install.sh --update   after `git pull`, take the new kit versions
set -e
ROOT=$(cd "$(dirname "$0")/.." && pwd)
UPDATE=0; [ "$1" = "--update" ] && UPDATE=1
STAMP=$(date +%Y%m%d)
mkdir -p "$ROOT/local/nightly"
# Plan first, then copy: every new file is staged next to its target, and only
# when all of them are staged are they moved into place. A failure while staging
# changes nothing. Only regular files are installed (test folders and other
# subfolders of the kit stay in homelab/).
PLAN=$(mktemp); STAGED=$(mktemp)
cleanup() { while IFS= read -r t; do rm -f "$t"; done < "$STAGED"; rm -f "$PLAN" "$STAGED"; }
trap cleanup EXIT
plan() { # src dest
  [ -f "$1" ] || return 0
  if [ -e "$2" ]; then
    cmp -s "$1" "$2" && return 0
    if [ $UPDATE = 1 ]; then printf 'update\t%s\t%s\n' "$1" "$2" >> "$PLAN"
    else echo "kept     ${2#$ROOT/} (differs from kit; --update to replace)"; fi
  else printf 'add\t%s\t%s\n' "$1" "$2" >> "$PLAN"; fi
}
for f in "$ROOT"/homelab/nightly/*; do plan "$f" "$ROOT/local/nightly/$(basename "$f")"; done
for f in "$ROOT"/homelab/readers/*.mjs; do plan "$f" "$ROOT/local/$(basename "$f")"; done
TAB=$(printf '\t')
while IFS="$TAB" read -r act src dest; do
  if ! cp "$src" "$dest.kit-new" 2>/dev/null; then echo "error: could not stage ${dest#$ROOT/}; nothing was changed" >&2; exit 1; fi
  echo "$dest.kit-new" >> "$STAGED"
done < "$PLAN"
while IFS="$TAB" read -r act src dest; do
  if [ "$act" = update ]; then cp -p "$dest" "$dest.bak-$STAMP"; fi
  mv -f "$dest.kit-new" "$dest"
  if [ "$act" = update ]; then echo "updated  ${dest#$ROOT/} (old: .bak-$STAMP)"; else echo "added    ${dest#$ROOT/}"; fi
done < "$PLAN"
: > "$STAGED"
echo "kit: $(grep -c '^add' "$PLAN") added, $(grep -c '^update' "$PLAN") updated"
chmod +x "$ROOT"/local/nightly/*.sh
[ -e "$ROOT/local/nightly/nightly.config.json" ] || { cp "$ROOT/local/nightly/nightly.config.example.json" "$ROOT/local/nightly/nightly.config.json"; echo "added    local/nightly/nightly.config.json (edit it)"; }
[ -e "$ROOT/config/roles-board.json" ] || { cp "$ROOT/config/roles-board.example.json" "$ROOT/config/roles-board.json"; echo "added    config/roles-board.json (edit the categories)"; }
# Declare the fork's own files to update-system (config/local-paths.txt, git-ignored), so
# `update-system.mjs apply` leaves them alone and the SYSTEM_PATHS coverage check passes.
for p in homelab/ config/roles-board.example.json; do
  grep -qxF "$p" "$ROOT/config/local-paths.txt" 2>/dev/null || { echo "$p" >> "$ROOT/config/local-paths.txt"; echo "declared $p in config/local-paths.txt"; }
done
# Job-alert mail reader dependencies (homelab/mail/node_modules, git-ignored)
if [ ! -d "$ROOT/homelab/mail/node_modules" ] || [ $UPDATE = 1 ]; then
  (cd "$ROOT/homelab/mail" && npm ci --no-audit --no-fund --silent) && echo "deps     homelab/mail (imapflow, mailparser)"
fi
echo "done. Next: edit local/nightly/nightly.config.json, then see homelab/INSTALL.md."
