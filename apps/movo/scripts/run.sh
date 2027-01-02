#!/usr/bin/env bash
# Shows the app on a simulated device: scripts/run.sh iphone | ipad | appletv | android | androidtv     BUILD=1 builds it anew (after a new package or a change in app.config.ts)
# Code comes from Metro (scripts/metro.sh phone | tv), so a change in src/ needs no build. One simulator at a time on this Mac.
# DEVICE="movo find" METRO=6770: a simulator of your own, with its code from a Metro of your own, next to the one somebody else is looking at.
# HEAVY="zsh /path/to/slot.sh apps" puts builds into a queue.
set -euo pipefail
cd "$(dirname "$0")/.."; root=$PWD; id=com.unhingged.movo.dev
case ${1:-} in
  iphone) kind=phone os=ios name='movo iPhone' type='iPhone 18 Pro (com' runtime=iOS ;;
  ipad) kind=phone os=ios name='movo iPad' type='iPad Pro 11-inch (M5) (com' runtime=iOS ;;
  appletv) kind=tv os=ios name='movo Apple TV' type='Apple TV 4K (3rd generation) (at 1080p)' runtime=tvOS ;;
  android) kind=phone os=android name=movo_phone ;;
  androidtv) kind=tv os=android name=movo_tv ;;
  *) sed -n 2,4p "$0"; exit 2 ;;
esac
port=${METRO:-$([ $kind = tv ] && echo 6751 || echo 6750)}; [ $os = android ] || name=${DEVICE:-$name}

if [ $os = ios ]; then
  app="$root/.native/app/$kind/movoDev.app"; sdk=$([ $kind = tv ] && echo appletvsimulator || echo iphonesimulator)
  udid=$(xcrun simctl list devices | grep -F "    $name (" | grep -oE '[0-9A-F]{8}-[0-9A-F-]{27}' | head -1 || true)
  if [ -z "$udid" ]; then
    rt=$(xcrun simctl list runtimes | grep "^$runtime" | tail -1 | grep -oE 'com\.apple[^ ]+' || true); [ -n "$rt" ] || { echo "Xcode has no $runtime runtime yet: xcodebuild -downloadPlatform $runtime (several GB)"; exit 1; }
    dt=$(xcrun simctl list devicetypes | grep "^$type" | tail -1 | grep -oE 'com\.apple[^)]+'); udid=$(xcrun simctl create "$name" "$dt" "$rt")
  fi
  if [ -n "${BUILD:-}" ] || [ ! -d "$app" ]; then
    # The first time also makes the native project and gets its pods. What the build leaves behind goes: 2.4 GB, and only the finished app is needed
    ${HEAVY:-} scripts/native.sh $kind ios
    ${HEAVY:-} xcodebuild -workspace ios/movoDev.xcworkspace -scheme movoDev -configuration Debug -sdk "$sdk" -destination "id=$udid" -derivedDataPath .native/build/$kind COMPILER_INDEX_STORE_ENABLE=NO -quiet build > .native/build-$kind.log 2>&1 || { grep -E "error:" .native/build-$kind.log | head; exit 1; }
    mkdir -p "$(dirname "$app")"; rm -rf "$app"; cp -R .native/build/$kind/Build/Products/Debug-$sdk/movoDev.app "$app"; rm -rf .native/build/$kind
  fi
  xcrun simctl boot "$udid" 2>/dev/null || true; xcrun simctl bootstatus "$udid" >/dev/null
  xcrun simctl install "$udid" "$app"; xcrun simctl spawn "$udid" defaults write $id RCT_jsLocation "localhost:$port"
  xcrun simctl terminate "$udid" $id 2>/dev/null || true; xcrun simctl launch "$udid" $id
else
  sdk=${ANDROID_HOME:-$HOME/Library/Android/sdk}; adb=$sdk/platform-tools/adb; export ANDROID_HOME=$sdk # A project that was just made anew knows it from nowhere else
  "$adb" get-state >/dev/null 2>&1 || { "$sdk/emulator/emulator" -list-avds | grep -qx $name || { echo "There is no emulator called $name yet. Make it in Android Studio, or connect a device."; exit 1; }; nohup "$sdk/emulator/emulator" -avd $name -no-snapshot-save >/dev/null 2>&1 & "$adb" wait-for-device; }
  # The connection is there long before Android can install anything
  for _ in $(seq 90); do [ "$("$adb" shell getprop sys.boot_completed 2>/dev/null | tr -d '\r')" = 1 ] && "$adb" shell pm path android >/dev/null 2>&1 && break; sleep 2; done
  apk="$root/.native/app/$kind/movo.apk"
  if [ -n "${BUILD:-}" ] || [ ! -f "$apk" ]; then
    ${HEAVY:-} scripts/native.sh $kind android
    (cd android && ${HEAVY:-} ./gradlew -q app:assembleDebug -PreactNativeArchitectures=arm64-v8a -PreactNativeDevServerPort=$port); mkdir -p "$(dirname "$apk")"; cp android/app/build/outputs/apk/debug/app-debug.apk "$apk"
  fi
  "$adb" install -r "$apk"; bash scripts/android-host.sh $kind; "$adb" shell am start -n $id/.MainActivity >/dev/null
fi
