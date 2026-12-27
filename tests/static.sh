#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir "$1"
cp .nojekyll LICENSE index.html style.css app.mjs engine.mjs worker.mjs flow.mjs example.json "$1/"
