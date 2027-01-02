#!/usr/bin/env bash
# Puts movo on a real iPhone or Apple TV, with its code inside, so it runs without this Mac: scripts/device.sh iphone | appletv     INSTALL=0 only builds it, INSTALL=1 only installs the app that was made last
# The device has to be paired with Xcode, an iPhone also needs Developer Mode, and Xcode has to be signed in. While none is paired, the app is built without a signature, so faults show early.
# DEVICE="Living room" picks one of several, DEVELOPMENT_TEAM=… one of several teams. CLEAN=1 is for native.sh. HEAVY="zsh /path/to/slot.sh apps" puts builds into a queue, JOBS=4 leaves room for others.
set -euo pipefail
cd "$(dirname "$0")/.."; export APP_VARIANT=development; unset EXPO_TV
case ${1:-} in
  iphone) kind=phone type=iPhone sdk=iphoneos platform=iOS ;;
  # The code goes into the app during the build. Without EXPO_TV it would be the phone's
  appletv) kind=tv type=appleTV sdk=appletvos platform=tvOS; export EXPO_TV=1 ;;
  *) sed -n 2,4p "$0"; exit 2 ;;
esac
app=.native/app/$kind/device/movoDev.app log=.native/build-$kind-device.log made=.native/build/$kind-device

is="properties.hardware.deviceType = '$type' AND properties.connection.pairingState = 'paired' AND NOT properties.hardware.reality = 'simulated'${DEVICE:+ AND properties.state.name = '$DEVICE'}"
ask() { xcrun devicectl list devices --filter "$is$1" --columns udid --hide-default-columns --hide-headers 2>/dev/null | grep -oE '[0-9A-Fa-f]{8}-?[0-9A-Fa-f]{16,32}' || true; }
paired=$(ask ''); near=$(ask " AND NOT properties.connection.state = 'unavailable'")
[ "$(echo "$near" | wc -l)" -eq 1 ] || { echo "There are several. Say which one with DEVICE=\"its name\":"; xcrun devicectl list devices --filter "$is"; exit 1; }
signed() { codesign --verify --deep "$app" 2>/dev/null && [ -f "$app/embedded.mobileprovision" ]; }

if [ "${INSTALL:-}" != 1 ] || ! signed; then
  if [ -n "$paired" ]; then
    # The team stands in the signing certificate, so it is written nowhere here
    team=${DEVELOPMENT_TEAM:-$(security find-certificate -c 'Apple Development' -p 2>/dev/null | openssl x509 -noout -subject -nameopt multiline 2>/dev/null | sed -n 's/ *organizationalUnitName *= //p' | head -1)}
    [ -n "$team" ] || { echo "No signing certificate on this Mac. Sign in to Xcode (Settings, Apple Accounts), or set DEVELOPMENT_TEAM."; exit 1; }
    # The TV app shares a folder with its part on the Home Screen. That app group has to be registered once on developer.apple.com and given to both app ids: xcodebuild makes the ids, but no group
    sign=(-allowProvisioningUpdates CODE_SIGN_STYLE=Automatic "DEVELOPMENT_TEAM=$team")
  else sign=(CODE_SIGNING_ALLOWED=NO); fi
  # Only building needs no device, and one that comes and goes would stop it
  if [ -n "$near" ] && [ "${INSTALL:-}" != 0 ]; then to="id=$near"; sign+=(-allowProvisioningDeviceRegistration); else to="generic/platform=$platform"; fi
  ${HEAVY:-} scripts/native.sh $kind ios
  cmp -s ios/Podfile.lock ios/Pods/Manifest.lock || (cd ios && ${HEAVY:-} pod install)
  ${HEAVY:-} xcodebuild -workspace ios/movoDev.xcworkspace -scheme movoDev -configuration Release -sdk $sdk -destination "$to" -destination-timeout 60 -derivedDataPath $made ${JOBS:+-jobs $JOBS} COMPILER_INDEX_STORE_ENABLE=NO "${sign[@]}" -quiet build > $log 2>&1 || { grep -E 'error:' $log | sort -u | head; echo "All of it: $log"; exit 1; }
  rm -rf "$app"; mkdir -p "$(dirname "$app")"; cp -R $made/Build/Products/Release-$sdk/movoDev.app "$app"; rm -rf $made
fi

[ "${INSTALL:-}" != 0 ] || { echo "Built: $app"; exit 0; }
if ! signed; then echo "Built, not signed, because no $type is paired with this Mac: $app"; exit 3; fi
[ -n "$near" ] || { echo "Built and signed, but the $type can't be reached. Wake it up, then: INSTALL=1 scripts/device.sh $1"; exit 3; }
xcrun devicectl device install app --device "$near" "$app" || { echo "The app is finished, only not installed. Unlock the $type, then: INSTALL=1 scripts/device.sh $1"; exit 3; }
