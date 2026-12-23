#!/bin/sh
set -eu
cd "$(dirname "$0")"
test "$(uname -sm)" = "Linux x86_64" || { echo "Requires Linux x64" >&2; exit 1; }
node guard.mjs
npm ci --omit=dev --ignore-scripts --no-audit --no-fund
node prepare.mjs
node brand.mjs
node prepare-location.mjs || echo "Offline IP locations unavailable. Retry with node prepare-location.mjs." >&2
echo "Run node launcher.mjs to review privacy before opening Janus."
