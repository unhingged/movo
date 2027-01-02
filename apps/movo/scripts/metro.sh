#!/usr/bin/env bash
# Hands the code to the app and reloads it with every change: scripts/metro.sh phone (6750) | tv (6751). One for everybody who works on the same kind of screen.
set -euo pipefail
cd "$(dirname "$0")/.."; export APP_VARIANT=development
if [ "${1:-phone}" = tv ]; then export EXPO_TV=1; port=6751; else unset EXPO_TV; port=6750; fi
port=${METRO:-$port}
export NODE_OPTIONS="--require $PWD/scripts/steady.cjs${NODE_OPTIONS:+ $NODE_OPTIONS}"
exec bunx expo start --port $port --localhost
