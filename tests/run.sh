#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
export CAPTURE="${CAPTURE:-preview}"
mkdir -p "$CAPTURE"
py="${PYTHON:-python3}"
node cli.mjs
node cli.mjs --json > "$CAPTURE/report.json"
node cli.mjs --verify example.json "$CAPTURE/report.json"
node cli.mjs --sweep > "$CAPTURE/departures.csv"
cmp "$CAPTURE/departures.csv" departures.csv
node tests/check.mjs
"$py" -B tests/reference.py
node tests/bench.mjs > "$CAPTURE/performance.json"
cat "$CAPTURE/performance.json"
if [ -n "${BIDS:-}" ];then
 node tests/conference.mjs < "$BIDS" > "$CAPTURE/conference.json"
 cmp conference.json "$CAPTURE/conference.json"
 "$py" -B tests/crosscheck.py < "$BIDS"
fi
if [ "${BROWSER_TESTS:-0}" = 1 ]; then node tests/browser.cjs; fi
