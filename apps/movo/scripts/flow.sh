#!/usr/bin/env bash
# Runs a Maestro test on the shared simulator, with the same lock as shot.sh: scripts/flow.sh sign-in | join | player | a/file.yaml [-e NAME=value …]
# Without values it signs in to the made-up movo of scripts/movo.sh.
# DEVICE=android: on the emulator that runs, with a lock of its own. With several, name yours: ANDROID_SERIAL=emulator-5558, and PORT for another code server than 6750.
set -euo pipefail
cd "$(dirname "$0")/.."; f=$1; shift; [ -f "$f" ] || f=tests/flows/$f.yaml; name=${DEVICE:-movo iPhone} lock=/tmp/movo-shot.lock; case "$name" in *iPad*) lock=/tmp/movo-shot-ipad.lock ;; esac
if [ "$name" = android ]; then u=${ANDROID_SERIAL:-$("${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb" devices | awk '/device$/ {print $1; exit}')}; export ANDROID_SERIAL=$u; lock=/tmp/movo-shot-android${PORT:-}.lock
else u=$(xcrun simctl list devices booted | grep -F "    $name (" | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}' | head -1); [ -n "$u" ] || { echo "$name doesn't run: scripts/run.sh iphone"; exit 1; }; fi
[ -n "$u" ] || { echo "$name doesn't run: scripts/run.sh"; exit 1; }
until mkdir $lock 2>/dev/null; do sleep 1; done; trap 'rmdir $lock' EXIT
[ "$name" != android ] || bash scripts/android-host.sh phone fresh
maestro --device "$u" test -e MOVO=localhost:6752 -e NAME=Robin -e PASSWORD=made-up-for-tests "$@" "$f" 2>&1 | grep -E "COMPLETED|FAILED|WARNED|^Assertion" || { echo "STOPPED: $f did not reach its end"; exit 1; } # also when Maestro itself breaks off, which writes no FAILED
