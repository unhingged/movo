#!/bin/bash
# The measuring stage: the real movo, filled with the prototype's data. tools/README.md says how to use it.
#   stage.sh up [n]    builds what changed and starts n stages next to each other: 6700, 6710, 6720 ... (one without a number)
#   stage.sh down      stops them, and only them
#   stage.sh build     builds the server and the web app again, and the stages that run take them
#   stage.sh web       only the web app, if it fits the server that was built last. Reload the page to see it
#   stage.sh check     whether the programs answer in them, and a request gets ready. build does it as well
#   stage.sh copy <folder>  copies the newest build there, never a half one
#   stage.sh log [port]
set -u
here=$(cd "$(dirname "$0")" && pwd) root=$(cd "$here/../.." && pwd)
# Outside the project: the posters may not be copied into it
C=${MOVO_STAGE_CACHE:-$HOME/Library/Caches/movo-stage}
mkdir -p "$C/src/tools" "$C/good"
# One at a time: everybody builds in the same folder and restarts the same stages
lock() {
  until mkdir "$C/lock" 2>/dev/null; do kill -0 "$(cat "$C/lock/by" 2>/dev/null || echo $$)" 2>/dev/null || { rm -rf "$C/lock"; continue; }; [ "${told:-}" ] || echo "Somebody else is building, this waits for it"; told=1; sleep 1; done
  echo $$ > "$C/lock/by"; trap 'rm -rf "$C/lock"' EXIT
}
# Linux and macOS ask for it in different ways
clock() { date -r "$1" +%H:%M 2>/dev/null || date -d "@$1" +%H:%M; }
running() { docker ps -a --filter label=movo-stage --format '{{.Names}}'; }

# The new folder is in its place at once
swap() { rm -rf "$C/$1.old"; [ -e "$C/$1" ] && mv "$C/$1" "$C/$1.old"; mv "$C/$1.new" "$C/$1"; rm -rf "$C/$1.old"; }
# Only when the prototype or its reader is newer than what was read last
data() {
  [ -f "$C/data/worlds.json" ] && [ -z "$(find "$root/prototype/try.html" "$root/prototype/demo" "$here/read.mjs" -type f -newer "$C/data/worlds.json" -print -quit)" ] && return
  node "$here/read.mjs" "$C/data.new" >/dev/null && swap data
}

# Several people change the web app and the server at once. A part that doesn't build right now is taken as it was when it last did
web() {
  local out bad part
  rsync -rlc --delete --exclude node_modules --exclude dist "$root/web" "$C/src/"; ln -sfn "$root/web/node_modules" "$C/src/web/node_modules"
  # A name that is missing right now breaks the page that uses it, and not all of them
  echo 'import own from "./vite.config.ts"; import { mergeConfig } from "vite"; export default mergeConfig(own, { build: { rolldownOptions: { shimMissingExports: true } } })' > "$C/src/web/stage.config.mjs"
  for try in 1 2 3 4 5; do
    rm -rf "$C/web.new"
    out=$(cd "$C/src/web" && npx vite build --config stage.config.mjs --outDir "$C/web.new" --emptyOutDir --logLevel error 2>&1) && break
    # A missing export can be the fault of either file
    bad=$(echo "$out" | grep -oE "src/(slices/[a-z]+|kit|api|styles|[A-Za-z]+\.tsx?)" | sort -u)
    echo "The web app doesn't build: $(echo "$out" | grep -m1 "\[[A-Z_]*\]" | cut -c1-160)"
    [ $try = 5 ] || [ ! -d "$C/goodweb" ] && return 1
    for part in $bad; do echo "Taking $part as it last built"; if [ -d "$C/goodweb/$part" ]; then rsync -rlc --delete "$C/goodweb/$part/" "$C/src/web/$part/"; else cp "$C/goodweb/$part" "$C/src/web/$part"; fi; done
  done
  rsync -rlc --delete --exclude node_modules "$C/src/web/" "$C/goodweb/"
  # The page shows the stage's time
  perl -pi -e 's|</title>|</title>\n<script src="/stage/clock.js"></script>|' "$C/web.new/index.html"
  swap web
}

# Copies compare what is in a file and give it a new date: the compiler goes by dates, and an older file would look finished
# Without a version that compiled, a part is left out and its stand-in takes its place
server() {
  local out bad part without=
  rsync -rlc --delete --exclude bin --exclude obj --exclude wwwroot --exclude tests "$root/server" "$C/src/"
  rsync -rlc --delete "$here" "$C/src/tools/"
  cp "$root"/Directory.* "$C/src/"; for f in global.json .globalconfig .editorconfig; do [ -f "$root/$f" ] && cp "$root/$f" "$C/src/"; done
  # The prototype's movo is 0.1.0, whatever the real one has become
  for try in 1 2 3; do
    rm -rf "$C/app.new"
    out=$(cd "$C/src/tools/stage" && dotnet publish . -c Release -p:Version=0.1.0 "-p:Without=$without" -p:TreatWarningsAsErrors=false --artifacts-path "$C/build" -o "$C/app.new" -v q -nologo 2>&1) && break
    bad=$(echo "$out" | grep -E "error (CS|NU|MSB)" | grep -o "server/Movo\.[A-Za-z]*" | sort -u)
    echo "$out" | grep -E "error" | sort -u | sed "s/ \[.*//; s|$C/src/||" | cut -c1-220 | head -2
    [ -z "$bad" ] || [ $try = 3 ] && return 1
    if [ $try = 2 ] && [ -d "$C/good/Movo.Base" ]; then
      # Parts that changed together don't fit their older halves
      echo "Taking the whole server as it last compiled"; without=; rsync -rlc --delete "$C/good/" "$C/src/server/"; continue
    fi
    for part in $bad; do
      if [ -d "$C/good/${part#server/}" ]; then echo "Taking ${part#server/} as it last compiled"; rsync -rlc --delete "$C/good/${part#server/}/" "$C/src/$part/"
      else echo "Leaving out ${part#server/}"; without="$without+${part#server/Movo.}"; fi
    done
  done
  rsync -rlc --delete "$C/src/server/" "$C/good/"
  [ -n "$without" ] && for part in ${without//+/ }; do rm -rf "$C/good/Movo.$part"; done
  (cd "$C/app.new" && find . -type f | sort) > "$C/list.new"; mv "$C/list.new" "$C/app.new/list"
  ln -sfn /var/stage/c/web "$C/app.new/wwwroot"
  swap app
}

# What pages and server say to each other: the contracts without their comments, and every address
spoken() { (cd "$1" && grep -hvE '^[[:space:]]*(//|$)' Movo.Base/Contracts/*.cs; grep -rhoE --include='*.cs' --exclude-dir=bin --exclude-dir=obj --exclude-dir=tests 'Map(Get|Post|Put|Patch|Delete|Group)\("[^"]*"' . | sort); }
# New pages send what an older server doesn't know, and it would drop that without a word
fits() {
  [ ! -d "$C/good/Movo.Base" ] || [ "$(spoken "$root/server")" = "$(spoken "$C/good")" ] && return
  echo "The pages can't go onto the stage alone: what they and the server say to each other has changed since the server was built at $(clock "$(cat "$C/built")"), so they wait for the next stage.sh build."
  return 1
}

asked=$(date +%s)
build() {
  # Somebody who waited for the same thing began after this was asked for, so this is in it
  [ "$(cat "$C/built" 2>/dev/null || echo 0)" -gt "$asked" ] && { echo "The build of somebody else has this already"; return; }
  local began; began=$(date +%s)
  # Side by side, and the last good one stays when something doesn't build
  data & local d=$!; web & local w=$!; server; local s=$?; wait $d; wait $w
  [ -f "$C/web/index.html" ] || { echo "Once more, there is no web app from before"; sleep 5; web || { sleep 10; web; }; }
  [ $s = 0 ] || echo "The server doesn't build right now, the last one stays."
  [ -f "$C/data/worlds.json" ] || { echo "Without the prototype's data there is nothing to show."; return 1; }
  docker build -q -t movo-stage "$here" >/dev/null
  [ -f "$C/app/Movo.Stage.dll" ] && [ -f "$C/web/index.html" ] && echo "$began" > "$C/built"
}

# A stage takes a new build when nobody has used it for 5 seconds, or after 90 seconds
restart() {
  local port=$1 since; since=$(docker inspect -f '{{.State.StartedAt}}' "movo-stage-$port" 2>/dev/null)
  [ "$(cat "$C/taken-$port" 2>/dev/null)" = "$(cat "$C/built") $since" ] && { echo "$port has this build already"; return; }
  for i in $(seq 1 45); do
    idle=$(curl -fs -m 2 "http://localhost:$port/stage/idle" 2>/dev/null || echo 9999)
    [ "$idle" -ge 5 ] 2>/dev/null && break
    [ $i = 1 ] && echo "$port is in use, waiting for a quiet moment"; sleep 2
  done
  [ "$idle" -ge 5 ] 2>/dev/null || echo "$port was in use for 90 seconds. It restarts now, and what runs in it breaks off"
  start "$port" $([ "$port" = 6700 ] && echo ${STAGE_WORLDS:-9} || echo 4)
  wait_for "$port" && echo "http://localhost:$port" && echo "$(cat "$C/built") $(docker inspect -f '{{.State.StartedAt}}' "movo-stage-$port")" > "$C/taken-$port"
}

wait_for() { for i in $(seq 1 560); do curl -fs "http://localhost:$1/stage/state" >/dev/null 2>&1 && return 0; docker ps -q --filter "name=^movo-stage-$1\$" | grep -q . || break; sleep 0.25; done; docker logs --tail 20 "movo-stage-$1"; return 1; }

start() {
  local port=$1 worlds=$2
  while docker ps -aq --filter "name=^movo-stage-$port\$" | grep -q .; do docker rm -f "movo-stage-$port" >/dev/null 2>&1 || sleep 1; done
  # A world makes its own disks and its own network, and for that it needs these rights. It can reach nothing outside
  # Ubuntu forbids new disks in a container a second time, so there it needs one more
  docker run -d --name "movo-stage-$port" --label movo-stage --cap-add SYS_ADMIN --cap-add NET_ADMIN $([ "$(uname)" = Linux ] && echo --security-opt apparmor=unconfined) --tmpfs /run/stage -e STAGE_DATA=/var/stage/c/data -v "$C:/var/stage/c:ro" \
    -p "127.0.0.1:$port:$port" -p "127.0.0.1:$((port + 1000)):$((port + 1000))" movo-stage "$port" "$worlds" >/dev/null
}

# The least a build has to do: every connected program answers, and a request goes from asked to ready
check() { local name; for name in $(running); do node "$here/check.mjs" "${name##*-}" || return 1; done; }

case ${1:-} in up|down|web|build|copy) lock ;; esac
case ${1:-} in
  up)
    build || exit 1
    n=${2:-1}; ports=; for i in $(seq 0 $((n - 1))); do ports="$ports $((6700 + i * 10))"; done
    # Everybody shares the first one, so it holds more worlds. Each takes about 240 MB
    for p in $ports; do restart "$p" || exit 1; done; check ;;
  down) for name in $(running); do docker rm -f "$name" >/dev/null && echo "stopped $name"; done; true ;;
  web) fits && web ;;
  build) build || exit 1; for name in $(running); do restart "${name##*-}"; done; check ;;
  check) check ;;
  # It replaces app, web and data in there, so never in a folder that isn't a copy already
  copy) for part in app web data; do [ ! -e "$2/$part" ] || [ -f "$2/app/list" ] || { echo "$2 has a $part of its own. Give a new folder."; exit 1; }; done
    mkdir -p "$2" && rsync -a --delete --include='/app/***' --include='/web/***' --include='/data/***' --exclude='*' "$C/" "$2/" && echo "$2 has app, web and data of the build from $(clock "$(cat "$C/built")")" ;;
  log) docker logs -f --tail 200 "movo-stage-${2:-6700}" ;;
  *) sed -n '2,10p' "$0" ;;
esac
