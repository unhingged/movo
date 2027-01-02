#!/usr/bin/env bash
# Puts the native project of the phone or the TV in place. Expo always writes to ios/ and android/, so the other one waits in .native/ until it is its turn.
#   scripts/native.sh phone ios      scripts/native.sh tv android      CLEAN=1 makes it anew (after a new package or a change in app.config.ts)
set -euo pipefail
want=$1 os=$2 here="$(cd "$(dirname "$0")/.." && pwd)"; cd "$here"; mkdir -p .native
other=$([ "$want" = tv ] && echo phone || echo tv)
now=$(cat ".native/$os" 2>/dev/null || echo none)
if [ "$now" != "$want" ] && [ -d "$os" ]; then
  mkdir -p ".native/$other"; rm -rf ".native/$other/$os"; mv "$os" ".native/$other/$os"
fi
[ -d "$os" ] || { [ -d ".native/$want/$os" ] && mv ".native/$want/$os" "$os"; } || true
echo "$want" > ".native/$os"
export APP_VARIANT=development; [ "$want" = tv ] && export EXPO_TV=1 || unset EXPO_TV
if [ -n "${CLEAN:-}" ] || [ ! -d "$os" ]; then bunx expo prebuild --platform "$os" --clean; fi
