#!/bin/sh
# Makes the key that signs releases, once: install/release/new-key.sh ~/somewhere/safe/movo.key
# The private half stays there and never comes into this folder. The public half, movo.pub, goes into every movo from then on.
set -eu
[ $# -eq 1 ] || { echo "Say where the private half goes: $0 ~/somewhere/safe/movo.key"; exit 1; }
here=$(cd "$(dirname "$0")" && pwd -P) root=$(cd "$(dirname "$0")/../.." && pwd -P)
pub=${MOVO_PUB:-$here/movo.pub}
umask 077
mkdir -p "$(dirname "$1")"
key=$(cd "$(dirname "$1")" && pwd -P)/$(basename "$1")
case $key in "$root"/*) echo "$key is inside movo's own folder, and what is in there goes to GitHub. Choose a place outside of it. No key was made."; exit 1;; esac
[ ! -d "$key" ] || { echo "$key is a folder. Give the key a name too, such as $key/movo.key. No key was made."; exit 1; }
[ ! -e "$key" ] && [ ! -L "$key" ] || { echo "$key is already there, so nothing was changed. With another key, no movo that is installed today would believe another release."; exit 1; }
[ ! -e "$pub" ] || { echo "movo has a key already: $pub. Nothing was changed. With another key, no movo that is installed today would believe another release."; exit 1; }
[ -w "$(dirname "$pub")" ] || { echo "This account may not write into $(dirname "$pub"). No key was made."; exit 1; }
new=$(mktemp "$key.XXXXXX")
trap 'rm -f "$new" "$new.pub"' EXIT
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$new"
openssl pkey -in "$new" -pubout -out "$new.pub"
chmod 600 "$new"; chmod 644 "$new.pub"
mv -n "$new" "$key"
mv "$new.pub" "$pub"
echo "Done.
  $key
    The private half. Keep a second copy in another safe place, such as your password manager. Never send it to anybody, and never put it on GitHub.
    Whoever has it can make a release that every movo believes. Without it, no movo would hear about another version.
  $pub
    The public half. It belongs into the project, so commit it. It isn't a secret."
