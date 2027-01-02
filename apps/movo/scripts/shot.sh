#!/usr/bin/env bash
# Starts the app at one screen and takes a picture: scripts/shot.sh /title/m-129 out.png [dark|light] [text size, such as accessibility-large]
# SEAT=<a session, percent-encoded>: as somebody else at another movo, for this one start (src/api/lent.ts).
# Only one at a time: a lock keeps two agents from pulling the same simulator to two screens.
set -euo pipefail
path=$1 out=$2 look=${3:-light} size=${4:-large} name=${DEVICE:-movo iPhone} lock=/tmp/movo-shot.lock; case "$name" in *TV*) lock=/tmp/movo-shot-tv.lock ;; *iPad*) lock=/tmp/movo-shot-ipad.lock ;; *home*) lock=/tmp/movo-shot-home.lock ;; esac
u=$(xcrun simctl list devices booted | grep -F "    $name (" | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}' | head -1); [ -n "$u" ] || { echo "$name doesn't run: scripts/run.sh iphone"; exit 1; }
until mkdir $lock 2>/dev/null; do sleep 1; done; trap 'rmdir $lock' EXIT
[ "$name" != "${name#*TV}" ] || { xcrun simctl ui "$u" appearance "$look"; xcrun simctl ui "$u" content_size "$size"; }
id=com.unhingged.movo.dev; xcrun simctl terminate "$u" $id 2>/dev/null || true
xcrun simctl launch "$u" $id -movo_open "$path" ${SEAT:+-movo_seat "$SEAT"} >/dev/null; sleep "${WAIT:-9}"; xcrun simctl io "$u" screenshot "$out" >/dev/null 2>&1; sips -Z 1100 "$out" >/dev/null; echo "$out"
