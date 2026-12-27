#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
curl -q -fsSL --max-time 60 --max-filesize 2097152 'https://raw.githubusercontent.com/PrefLib/PrefLib-Data/main/datasets/00037%20-%20aamas/00037-00000001.cat' |
  node tests/conference.mjs
