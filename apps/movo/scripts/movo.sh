#!/usr/bin/env bash
# A made-up movo to try the apps with: scripts/movo.sh up | down. It answers at http://localhost:6752, knows only made-up services, and has an owner Robin with
# the password made-up-for-tests. Needs built servers (dotnet build server/Movo.Server server/Movo.Fakes), or MOVO_SERVER and MOVO_FAKES with the folders of others.
set -euo pipefail
root="$(cd "$(dirname "$0")/../../.." && pwd)"; server=${MOVO_SERVER:-$root/server/Movo.Server/bin/Debug/net10.0} fakes=${MOVO_FAKES:-$root/server/Movo.Fakes/bin/Debug/net10.0} at=${MOVO_AT:-${TMPDIR:-/tmp}/movo-apps} port=6752 outside=http://localhost:6753
stop() { for f in "$at/server.pid" "$at/fakes.pid"; do if [ -f "$f" ]; then kill "$(cat "$f")" 2>/dev/null || true; rm -f "$f"; fi; done; }
case ${1:-} in
  down) stop ;;
  up)
    stop; mkdir -p "$at/data"
    (cd "$fakes" && exec nohup dotnet Movo.Fakes.dll --port 6753) > "$at/fakes.log" 2>&1 & echo $! > "$at/fakes.pid"
    (cd "$server" && exec nohup dotnet Movo.Server.dll --port $port --data "$at/data" --Outside:Tmdb=$outside/tmdb/ --Outside:TmdbImages=$outside/tmdb/ --Outside:Resend=$outside/resend/ --Outside:Ntfy=$outside/ntfy --Outside:NCore=$outside/ncore/ --Outside:Sites=$outside/sites/ --SiteList=https://sites.movo.example/list.json --Outside:Releases=$outside/releases/ --Outside:Imdb=$outside/imdb/ --Outside:Omdb=$outside/omdb/ --Outside:OpenSubtitles=$outside/opensubtitles) > "$at/server.log" 2>&1 & echo $! > "$at/server.pid"
    for _ in $(seq 60); do curl -sf -m 2 -o /dev/null http://localhost:$port/api/me && break; sleep 1; done
    say() { curl -s -m 15 -o /dev/null -b "$at/jar" -c "$at/jar" -H 'X-Movo: 1' -H 'Content-Type: application/json' -X "$1" "http://localhost:$port/api$2" ${3:+-d "$3"}; }
    curl -s http://localhost:$port/api/me | grep -q '"setupDone":true' || { rm -f "$at/jar"; say POST /setup/owner '{"name":"Robin","password":"made-up-for-tests","email":null,"serverName":"Home","code":null}'; say PUT /catalogue/key '{"key":"0123456789abcdef0123456789abcdef","region":"US"}'; say POST /setup/done; }
    echo "http://localhost:$port, Robin, made-up-for-tests" ;;
  *) sed -n 2,4p "$0"; exit 2 ;;
esac
