#!/bin/sh
# Map-only scans for ALL title_filter keywords, block by block (A=1-24, B=25-48, C=49-72, ...;
# as many blocks of 24 as the keyword count needs),
# each block until every one of its keywords is read to its end. career-ops' own per-scan
# request cap (24) and request spacing are kept; there is a pause between scans.
# Each block keeps its own bookmarks in data/map-state/<V>.json (the Map state file only
# remembers the latest scan's searches). After the first scan of a block, a "focus" scan
# sends only the keywords still paging, so the 24 requests go to them (up to 4 pages each)
# instead of re-asking the keywords already read to their end.
# Order A, B, C, ...; afterwards A's bookmarks (= portals.yml order) are put back for the full scan.
# Usage: map-blocks.sh <LOG> <deadline epoch> [max scans per block]
# Caller holds the nightly lock. Stops on "rate limited"/"paused" or at the deadline.
ROOT=$(cd "$(dirname "$0")/../.." && pwd); cd "$ROOT" || exit 1
LOG=$1; DEADLINE=$2; MAX=${3:-12}; PAUSE=${MAP_PAUSE:-150}
FOCUS="$ROOT/data/portals-map-focus.yml"
BLOCKS=$(node local/nightly/make-map-variant.mjs "$ROOT" --list) || exit 1
echo "[$(date -Is)] map blocks: $BLOCKS" >>"$LOG"
for V in $BLOCKS; do node local/nightly/make-map-variant.mjs "$ROOT" $V || exit 1; done
for V in $BLOCKS; do
  n=0
  while :; do
    # Never "done" before the first scan of the night: bookmarks read to their end yesterday
    # still have to ask the Map what is new since.
    if [ $n -gt 0 ] && node local/nightly/catchup-status.mjs "$ROOT" $V "$FOCUS" >>"$LOG"; then echo "[$(date -Is)] block $V read to its end after $n scans" >>"$LOG"; break; fi
    [ $n -ge $MAX ] && { echo "[$(date -Is)] block $V: max $MAX scans reached, rest next night" >>"$LOG"; break; }
    [ $(date +%s) -ge $DEADLINE ] && { echo "[$(date -Is)] block $V: deadline reached" >>"$LOG"; break; }
    [ $n -gt 0 ] && sleep $PAUSE
    # First scan of the night: the whole block (picks up what is new for every keyword).
    if [ $n -eq 0 ]; then CFG="$ROOT/data/portals-map-$V.yml"; else CFG="$FOCUS"; fi
    n=$((n+1)); echo "[$(date -Is)] map scan $V-$n ($( [ $n -eq 1 ] && echo all || echo focus ))" >>"$LOG"
    node local/nightly/map-state.mjs "$ROOT" load $V
    CAREER_OPS_PORTALS="$CFG" CAREER_OPS_SCAN_TRIGGER=schedule CAREER_OPS_SCAN_TIMEOUT_MS=480000 \
      timeout 540 node scan.mjs --quiet 2>&1 | grep -E "career-ops Map|career-ops index +[0-9]|rate.limit|refused|paused|Error" >>"$LOG"
    node local/nightly/map-state.mjs "$ROOT" merge $V
    if tail -6 "$LOG" | grep -qi "rate.limit\|paused"; then echo "[$(date -Is)] STOPPED: Map rate limited / paused" >>"$LOG"; node local/nightly/map-state.mjs "$ROOT" load A; exit 2; fi
  done
done
node local/nightly/map-state.mjs "$ROOT" load A
