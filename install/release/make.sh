#!/bin/sh
# Makes the files of a release, in a folder. Nothing is sent anywhere.
#   MOVO_KEY=~/somewhere/safe/movo.key install/release/make.sh 0.2.0 <folder> news.txt docker
#   MOVO_KEY=~/somewhere/safe/movo.key install/release/make.sh 0.2.0 <folder> news.txt [win-x64 osx-arm64 osx-x64]
# news.txt: up to six short lines, the ones people see under "movo 0.2.0 is ready".
# docker: only release.json and release.json.sig. That is all a movo in Docker needs, and it takes a second.
# <folder>/<system> is the program, for the installers. The zips, release.json and release.json.sig go to the release on GitHub, tag v0.2.0.
set -eu
[ $# -ge 3 ] && [ -f "${MOVO_KEY:-}" ] || { sed -n '2,8p' "$0"; exit 1; }
pub=${MOVO_PUB:-$(dirname "$0")/movo.pub}
[ -f "$pub" ] || { echo "There is no $pub. Make the key first: install/release/new-key.sh"; exit 1; }
[ "$(openssl pkey -in "$MOVO_KEY" -pubout)" = "$(cat "$pub")" ] || { echo "$MOVO_KEY doesn't belong to $pub. No movo would take this release."; exit 1; }
version=$1 out=$2 news=$3; shift 3
echo "$version" | grep -qE '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "$version isn't a version. Write it like 0.2.0, without the v."; exit 1; }
[ -f "$news" ] || { echo "There is no $news. Write up to six short lines in it, about what is new."; exit 1; }
lines=$(tr '\t' ' ' < "$news" | tr -d '\000-\010\013-\037' | sed -e 's/^ *//' -e 's/ *$//' -e '/^$/d')
[ -n "$lines" ] && [ "$(printf '%s\n' "$lines" | wc -l)" -le 6 ] && ! printf '%s\n' "$lines" | grep -qE '^.{121}' || { echo "$news needs one to six lines, each at most 120 letters long. movo shows no more."; exit 1; }
[ $# -gt 0 ] || set -- win-x64 osx-arm64 osx-x64
[ "$*" != docker ] || set --
for system in "$@"; do case $system in win-x64|osx-arm64|osx-x64) ;; *) echo "$system isn't a system movo runs on: win-x64, osx-arm64 or osx-x64. Or only docker, by itself."; exit 1;; esac; done
root=$(cd "$(dirname "$0")/../.." && pwd)
mkdir -p "$out"; out=$(cd "$out" && pwd -P)
# The old files of a release are deleted below. So this only works in an empty folder, or in one that it has made itself.
[ -f "$out/.movo-release" ] || [ -z "$(ls -A "$out")" ] || { echo "$out isn't empty, and no release was made there. Give an empty or a new folder. Nothing was deleted."; exit 1; }
echo "$version" > "$out/.movo-release"
[ $# -eq 0 ] || [ -n "${MOVO_NO_WEB:-}" ] || (cd "$root/web" && npm run build)

files= zips=
for system in "$@"; do
  rm -rf "$out/$system"
  dotnet publish "$root/server/Movo.Server" -c Release -r "$system" --self-contained true -p:Version="$version" -p:DebugType=none ${MOVO_BUILD:-} -o "$out/$system" -v q
  zip=movo-$version-$system.zip
  rm -f "$out/$zip"
  (cd "$out/$system" && zip -qry "../$zip" .)
  sum=$(openssl dgst -sha256 -r "$out/$zip" | cut -d' ' -f1)
  files="$files${files:+, }\"$system\": { \"name\": \"$zip\", \"size\": $(wc -c < "$out/$zip" | tr -d ' '), \"sha256\": \"$sum\" }" zips="$zips$zip "
done

lines=$(printf '%s\n' "$lines" | sed -e 's/[\\"]/\\&/g' -e 's/.*/"&"/' | paste -sd, -)
printf '{ "version": "%s", "keeper": 1, "news": [%s], "files": { %s } }\n' "$version" "$lines" "$files" > "$out/release.json"
openssl dgst -sha256 -sign "$MOVO_KEY" -out "$out/release.json.sig" "$out/release.json"
openssl dgst -sha256 -verify "$pub" -signature "$out/release.json.sig" "$out/release.json" > /dev/null
echo "$out: ${zips}release.json release.json.sig"
