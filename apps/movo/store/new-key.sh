#!/bin/sh
# Makes the key that signs movo's Android apps before they go to Google Play, once: apps/movo/store/new-key.sh ~/somewhere/safe/movo-upload.p12
# It asks for a new password, twice. The key and the password stay with you and never come into this folder.
set -eu
[ $# -eq 1 ] || { echo "Say where the key goes: $0 ~/somewhere/safe/movo-upload.p12"; exit 1; }
root=$(cd "$(dirname "$0")/../../.." && pwd -P)
command -v keytool >/dev/null && keytool -help >/dev/null 2>&1 || { echo "This needs Java. On a Mac: brew install openjdk. No key was made."; exit 1; }
umask 077
mkdir -p "$(dirname "$1")"
key=$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")
case $key in "$root"/*) echo "$key is inside movo's own folder, and what is in there goes to GitHub. Choose a place outside of it. No key was made."; exit 1;; esac
[ ! -d "$key" ] || { echo "$key is a folder. Give the key a name too, such as $key/movo-upload.p12. No key was made."; exit 1; }
[ ! -e "$key" ] && [ ! -L "$key" ] || { echo "$key is already there, so nothing was changed. Google Play takes movo only with the key it knows."; exit 1; }
new=$(mktemp -d "$key.XXXXXX")
trap 'rm -rf "$new"' EXIT
# Google wants a key that lasts for at least 25 years
keytool -genkeypair -alias movo -keyalg RSA -keysize 4096 -validity 11000 -storetype PKCS12 -dname "CN=movo" -keystore "$new/key"
chmod 600 "$new/key"
mv -n "$new/key" "$key"
echo "Done.
  $key
    The key. Keep a second copy in another safe place, such as your password manager, and the password there too. Never send it to anybody, and never put it on GitHub.
    Whoever has both can send movo's Android app to Google in your name. If you lose it, Google can take another one instead, when you ask for that in Play Console.
  To sign an app with it: jarsigner -keystore \"$key\" movo.aab movo"
