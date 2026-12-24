#!/bin/sh
# Installs the nightly run in this user's crontab at nightly.config.json "start".
# Re-run after changing the start time. Remove with off.sh.
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cfg() { node "$ROOT/local/nightly/cfg.mjs" "$1"; }
LABEL=$(cfg label); TZV=$(cfg timezone); START=$(cfg start)
H=${START%%:*}; M=${START##*:}
# strip leading zeros (POSIX sh has no 10#; "08" would be read as octal)
H=${H#0}; M=${M#0}; H=${H:-0}; M=${M:-0}
TAG="career-ops nightly ($LABEL, $ROOT)"
{ crontab -l 2>/dev/null | sed "/>>> career-ops nightly ($LABEL,/,/<<< career-ops nightly ($LABEL)/d"
  echo "# >>> $TAG >>>"; echo "CRON_TZ=$TZV"; echo "$M $H * * * $ROOT/local/nightly/run.sh night"; echo "# <<< career-ops nightly ($LABEL) <<<"; } | crontab -
crontab -l | sed -n "/>>> career-ops nightly ($LABEL,/,/<<< career-ops nightly ($LABEL)/p"
