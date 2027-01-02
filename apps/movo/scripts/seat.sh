#!/usr/bin/env bash
# Signs somebody in at a made-up movo and prints their seat, for shot.sh and the tests: SEAT=$(scripts/seat.sh localhost:6763 Robin made-up-for-tests) scripts/shot.sh /player?titleId=m-126 out.png
# Only for made-up people: the seat holds a sign-in. Nothing of it is saved on the simulator (src/api/lent.ts).
set -euo pipefail
exec python3 -I - "$@" <<'P'
import json, sys, urllib.parse, urllib.request
at, name, password = sys.argv[1:4]
base = at if at.startswith('http') else 'http://' + at
ask = urllib.request.Request(base + '/api/session', json.dumps({'name': name, 'password': password, 'device': {'kind': 'iphone', 'name': 'Test'}}).encode(), {'X-Movo': '1', 'Content-Type': 'application/json'})
got = json.load(urllib.request.urlopen(ask, timeout=15)); p = got['person']
print(urllib.parse.quote(json.dumps({'base': base, 'seats': [{'id': p['id'], 'name': p['name'], 'token': got['token'], **({'picture': p['picture']} if p.get('picture') else {})}], 'now': p['id']}), safe=''))
P
