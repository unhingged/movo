#!/usr/bin/env bash
# Tells the app on an emulator to fetch its code from localhost, through adb: scripts/android-host.sh phone | tv [fresh]
# An emulator otherwise asks 10.0.2.2, and Expo's server answers only to localhost. fresh: forgets everything the app knew, as after installing it.
set -euo pipefail
id=com.unhingged.movo.dev adb=${ANDROID_HOME:-$HOME/Library/Android/sdk}/platform-tools/adb port=${PORT:-$([ "${1:-phone}" = tv ] && echo 6751 || echo 6750)}
# Only a development build asks for the local network, to reach Metro
[ "${2:-}" != fresh ] || { "$adb" shell pm clear $id >/dev/null; "$adb" shell pm grant $id android.permission.ACCESS_LOCAL_NETWORK 2>/dev/null || true; }
"$adb" shell am force-stop $id; "$adb" reverse tcp:$port tcp:$port >/dev/null
printf '<?xml version="1.0" encoding="utf-8" standalone="yes" ?>\n<map><string name="debug_http_host">localhost:%s</string></map>\n' $port | "$adb" shell "run-as $id sh -c 'mkdir -p shared_prefs && cat > shared_prefs/${id}_preferences.xml'"
