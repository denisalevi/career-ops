#!/bin/sh
# Nightly career-ops run. Times, workers and
# triage rules come from local/nightly/nightly.config.json. Cron (install-cron.sh) calls
#   run.sh night  at "start": full scan, then (from "map_not_before") map, then eval:
#   map   Map-only scans of ALL keywords, block by block until each is read to its end
#         (local/nightly/map-blocks.sh; stops at "map_deadline" at the latest)
#   full  full scan (companies, boards, local parsers, Map)
#   eval  Haiku triage + Sonnet evaluation of worth+maybe; a usage limit ends it for the
#         night (no retries), the rest stays in Pending
# One lock: steps never overlap; a step that cannot get the lock in 60 min gives up.
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cd "$ROOT" || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
cfg() { node "$ROOT/local/nightly/cfg.mjs" "$1"; }
export TZ="$(cfg timezone)"; MAP_AT="$(cfg map_not_before)"; MAP_END="$(cfg map_deadline)"
DAY=$(date +%F)
mkdir -p data/nightly
LOG="data/nightly/$DAY.log"
exec 9>"$ROOT/data/nightly/.lock"
flock -w 3600 9 || { echo "[$(date -Is)] $1: lock timeout" >>"$LOG"; exit 1; }
case "$1" in
  map|full|eval|night|mail) ;;
  *) echo "usage: run.sh map|full|eval|night|mail"; exit 2 ;;
esac
do_map() {
  echo "[$(date -Is)] map: all keyword blocks" >>"$LOG"
  local/nightly/map-blocks.sh "$LOG" $(date -d "today $MAP_END" +%s) "$(cfg map_max_scans_per_block)" 2>>"$LOG"
}
do_full() {
  { echo "[$(date -Is)] full scan"; timeout 1500 node scan.mjs --quiet 2>&1 | tail -40; } >>"$LOG" 2>&1
  node local/nightly/map-state.mjs "$ROOT" merge A   # the full scan's Map part pages block A
}
do_mail() {  # job-alert mailbox (homelab/mail); silent no-op without local/mail-alerts.env
  [ -f local/mail-alerts.env ] && [ -d homelab/mail/node_modules ] && timeout 900 node homelab/mail/mail-alerts.mjs >>"$LOG" 2>&1
  return 0
}
# A retry loop (retry-eval.sh) holds data/nightly/.retry-lock while it runs.
retry_running() { [ -f data/nightly/.retry-lock ] && ! flock -n data/nightly/.retry-lock true; }
do_eval() {
  do_mail
  if retry_running; then echo "[$(date -Is)] eval: a retry loop is running, it evaluates the new finds" >>"$LOG"; return; fi
  echo "[$(date -Is)] eval" >>"$LOG"
  timeout 21600 node local/nightly/triage-eval.mjs >>"$LOG.eval-stdout" 2>&1
  # Cut short by a usage limit: stop for the night, no retries (a retry at night would leave
  # the limit used up in the morning). What is left stays in Pending; retry-eval.sh can be
  # started by hand in the day.
  tail -5 "$LOG.eval-stdout" | grep -q "stop reason: usage limit" && echo "[$(date -Is)] eval: usage limit, stopping for the night; the rest stays in Pending" >>"$LOG"
}
case "$1" in
  map) do_map ;; full) do_full ;; eval) do_eval ;; mail) do_mail ;;
  # The Map catalog is rebuilt at about 01:40 Europe/Berlin time when it is rebuilt: full scan
  # first, then the Map step from map_not_before so it sees that night's build.
  night) do_full; w=$(( $(date -d "today $MAP_AT" +%s) - $(date +%s) )); [ $w -gt 0 ] && sleep $w; do_map; do_eval ;;
esac
