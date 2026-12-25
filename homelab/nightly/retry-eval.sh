#!/bin/sh
# Retry loop for a nightly cut short by a usage limit. run.sh starts it in the background
# when triage-eval.mjs ends with "stop reason: usage limit" and roles are still pending.
# Each pass runs the catch-up runner (Haiku triage for what is not triaged yet, the
# closed-posting gate, Sonnet on worth+maybe). After a pass that hits the limit again it
# waits "retry_wait_min" (default 30) minutes and goes again, until Pending is empty or a
# pass ends without a usage limit. It yields before the next nightly: no new work from 30
# minutes before "start", every worker stopped 10 minutes before it, so the two never
# overlap and no role is evaluated twice (what is left stays in Pending for the nightly).
# Only one copy runs (lock data/nightly/.retry-lock; run.sh checks it).
cd "$(dirname "$0")/../.." || exit 1
export PATH="$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin"
cfg() { node local/nightly/cfg.mjs "$1"; }
export TZ="$(cfg timezone)"
mkdir -p data/nightly
LOG="data/nightly/retry-eval-$(date +%F).log"
say() { echo "[$(date -Is)] $*" >>"$LOG"; }
exec 8>data/nightly/.retry-lock
flock -n 8 || { say "another retry loop is running"; exit 0; }
START=$(cfg start); WAIT_MIN=$(cfg retry_wait_min); WAIT=$(( ${WAIT_MIN:-30} * 60 ))
P=$(cfg workers); P=${P:-3}
now=$(date +%s); next=$(date -d "today $START" +%s)
[ "$next" -le "$now" ] && next=$(date -d "tomorrow $START" +%s)
YIELD=$((next - 1800)); HARD=$((next - 600))
pending() { grep -c '^- \[ \]' data/pipeline.md; }
say "retry loop up: pending $(pending), workers $P, yields at $(date -d @$YIELD +%H:%M)"
i=0
while :; do
  [ "$(date +%s)" -ge $((YIELD - 600)) ] && { say "next nightly is close, leaving the rest to it"; break; }
  i=$((i+1))
  node local/nightly/triage-eval-catchup.mjs --reuse-triage --worth-first --parallel "$P" \
    --id-tag "rt$(date +%H%M)x$i" --stop-new "@$YIELD" --hard "@$HARD" >>"$LOG" 2>&1
  left=$(pending)
  say "pass $i ended, pending $left"
  [ "$left" -eq 0 ] && { say "queue empty, done"; break; }
  tail -40 "$LOG" | grep -q "stop reason: usage limit" || { say "no usage limit in this pass, stopping (failed roles stay in Pending)"; break; }
  wake=$(( $(date +%s) + WAIT )); [ "$wake" -gt $((YIELD - 600)) ] && { say "usage limit; next try would be past the yield time, leaving the rest to the nightly"; break; }
  say "usage limit: waiting $((WAIT / 60)) min"; sleep "$WAIT"
done
say "retry loop end, pending $(pending)"
