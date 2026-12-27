#!/bin/bash
# A headless screenshot of a board in prototype/, in light or dark, after moviees'. Look at a board before calling it done.
#
#   tools/board-shot.sh <board.html> <light|dark> <out.png> [width=1440] [height=1600] [scale=1]
#
# Uses Playwright's headless shell (npx playwright install chromium).
set -euo pipefail
if [ $# -lt 3 ] || { [ "$2" != light ] && [ "$2" != dark ]; }; then sed -n '4p' "$0" | cut -c5-; exit 1; fi
root="$(cd "$(dirname "$0")/.." && pwd)"; board="$root/prototype/${1#prototype/}"
[ -f "$board" ] || { echo "no board at $board"; exit 1; }
shell="$(ls -d "$HOME"/Library/Caches/ms-playwright/chromium_headless_shell-*/*/chrome-headless-shell 2>/dev/null | sort -V | tail -1 || true)"
[ -n "$shell" ] || { echo "No headless Chromium: run npx playwright install chromium"; exit 1; }
"$shell" --allow-file-access-from-files --hide-scrollbars --window-size="${4:-1440},${5:-1600}" --force-device-scale-factor="${6:-1}" \
  --virtual-time-budget=5000 --screenshot="$3" "file://$board?theme=$2" 2>/dev/null
echo "$3"
