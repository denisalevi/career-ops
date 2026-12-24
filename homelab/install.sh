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
put() { # src dest
  if [ -e "$2" ]; then
    if cmp -s "$1" "$2"; then return; fi
    if [ $UPDATE = 1 ]; then cp -p "$2" "$2.bak-$STAMP"; cp "$1" "$2"; echo "updated  ${2#$ROOT/} (old: .bak-$STAMP)"
    else echo "kept     ${2#$ROOT/} (differs from kit; --update to replace)"; fi
  else cp "$1" "$2"; echo "added    ${2#$ROOT/}"; fi
}
for f in "$ROOT"/homelab/nightly/*; do put "$f" "$ROOT/local/nightly/$(basename "$f")"; done
chmod +x "$ROOT"/local/nightly/*.sh
for f in "$ROOT"/homelab/readers/*.mjs; do put "$f" "$ROOT/local/$(basename "$f")"; done
[ -e "$ROOT/local/nightly/nightly.config.json" ] || { cp "$ROOT/local/nightly/nightly.config.example.json" "$ROOT/local/nightly/nightly.config.json"; echo "added    local/nightly/nightly.config.json (edit it)"; }
[ -e "$ROOT/config/roles-board.json" ] || { cp "$ROOT/config/roles-board.example.json" "$ROOT/config/roles-board.json"; echo "added    config/roles-board.json (edit the categories)"; }
# Job-alert mail reader dependencies (homelab/mail/node_modules, git-ignored)
if [ ! -d "$ROOT/homelab/mail/node_modules" ] || [ $UPDATE = 1 ]; then
  (cd "$ROOT/homelab/mail" && npm ci --no-audit --no-fund --silent) && echo "deps     homelab/mail (imapflow, mailparser)"
fi
echo "done. Next: edit local/nightly/nightly.config.json, then see homelab/INSTALL.md."
