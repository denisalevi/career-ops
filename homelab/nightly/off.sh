#!/bin/sh
# Removes only this install's nightly career-ops lines from the crontab.
ROOT=$(cd "$(dirname "$0")/../.." && pwd); LABEL=$(node "$ROOT/local/nightly/cfg.mjs" label)
crontab -l 2>/dev/null | sed "/>>> career-ops nightly ($LABEL,/,/<<< career-ops nightly ($LABEL)/d" | crontab - && echo "nightly run removed"
