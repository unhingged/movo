#!/bin/sh
# For Linux: runs a test as user number 1000. movo in its image is that user, so it can only save something in a folder that belongs to 1000. Most people at home are 1000 themselves and
# don't need this. On the computers of GitHub somebody else is signed in.
#   install/test/as-1000.sh node install/test/docker.mjs /tmp/movo-docker
set -eu
[ "$(id -u)" != 1000 ] || exec "$@"
browsers=${PLAYWRIGHT_BROWSERS_PATH:-$HOME/.cache/ms-playwright}
home=$(mktemp -d); sudo chown 1000:1000 "$home"
# It has to get to the project, to the browser of the tests and to Docker
for p in "$PWD" "$(command -v "$1")" "$browsers" ${MOVO_PLAYWRIGHT:+"$MOVO_PLAYWRIGHT"}; do [ -e "$p" ] || continue; while [ "$p" != / ]; do [ -k "$p" ] || [ ! -O "$p" ] || chmod a+rX "$p"; p=$(dirname "$p"); done; done
# XDG_RUNTIME_DIR names a folder of whoever is signed in. .NET wants to write there, and 1000 may not
status=0
sudo --preserve-env=PATH,MOVO_ONE,MOVO_ROUNDS,MOVO_FILE,MOVO_IMAGE,MOVO_NO_BUILD,MOVO_KEEP,MOVO_PLAYWRIGHT setpriv --reuid=1000 --regid=1000 --groups="$(stat -Lc %g /var/run/docker.sock)" \
  env -u XDG_RUNTIME_DIR HOME="$home" PATH="$PATH" PLAYWRIGHT_BROWSERS_PATH="$browsers" DOTNET_CLI_TELEMETRY_OPTOUT=1 DOTNET_NOLOGO=1 "$@" || status=$?
sudo rm -rf "$home"; exit $status
