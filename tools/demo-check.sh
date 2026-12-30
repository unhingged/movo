#!/bin/bash
# Presses every control of the prototype (prototype/try.html) in every use case and prints what is wrong.
#
#   tools/demo-check.sh            all use cases, in small parts, as many at a time as the computer has room for (MOVO_ROOM=1 for fewer)
#   tools/demo-check.sh ID [w]     one use case (or "all"), optionally at another window width
set -euo pipefail
root="$(cd "$(dirname "$0")/.." && pwd)"; what="${1:-all}"; width="${2:-1440}"; out="$(mktemp -d)"; trap 'rm -rf "$out"' EXIT
shell="$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$shell" ] || { echo "No headless Chromium: run npx playwright install chromium"; exit 1; }
# The check throws away what is over by itself (gc in demo/walk.js), otherwise one browser keeps gigabytes
one() { "$shell" --js-flags=--expose-gc --allow-file-access-from-files --user-data-dir="$out/p$2" --window-size="$width,1000" --virtual-time-budget=120000 --dump-dom "file://$root/prototype/try.html?check=$1&still&theme=light" > "$out/$2.html" 2>/dev/null || true; }
# Uneven parts would leave most of the computer waiting for the longest one, so there are many small ones in a queue.
# Three processors stay free for everything else
if [ "$what" = all ]; then
  parts=36; room=$(( $(sysctl -n hw.ncpu 2>/dev/null || nproc) - 3 )); [ "$room" -gt 1 ] || room=1
  # One browser needs up to 3 GB. Too many at once and the computer begins to use its disk as memory
  gb=$(( $(sysctl -n hw.memsize 2>/dev/null || echo $(( $(awk '/MemTotal/{print $2}' /proc/meminfo) * 1024 ))) / 1073741824 )); [ "$room" -le $((gb / 10)) ] || room=$((gb / 10)); [ "$room" -gt 1 ] || room=1; room="${MOVO_ROOM:-$room}"
  export shell root width out; export -f one
  seq 0 $((parts - 1)) | xargs -P "$room" -I{} bash -c 'one "{}of'$parts'" "{}"'
else one "$what" 0; fi
python3 - "$out"/*.html <<'P'
import sys, re, html, json
t = dict(cases=0, places=0, presses=0); bad = []; wide = set()
for f in sys.argv[1:]:
    m = re.search(r'<pre id="result">(.*?)</pre>', open(f, encoding='utf-8', errors='replace').read(), re.S)
    if not m: bad.append(dict(kind='did not finish', where=f.split('/')[-1], what='no result')); continue
    r = json.loads(html.unescape(m.group(1))); bad += r['problems']; wide.add(r.get('width'))
    for k in t: t[k] += r[k]
if not t['cases'] and not bad: bad.append(dict(kind='nothing checked', where='tools/demo-check.sh', what='no use case has this name'))
print("{cases} use cases, {places} places, {presses} presses, {n} problems, in a window {w} wide".format(n=len(bad), w=" and ".join(str(x) for x in sorted(wide, key=str)), **t))
for p in bad: print("  {kind}: {where}: {what}".format(**p))
sys.exit(1 if bad else 0)
P
