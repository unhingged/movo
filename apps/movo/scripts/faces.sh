#!/usr/bin/env bash
# Makes the pictures of the regulars from their drawings: src/faces/art/cat.svg becomes cat-128.webp and so on. Run it after a drawing changed. It needs librsvg and webp (brew install librsvg webp).
# Finished pictures and not the drawings themselves, because one drawing is up to 73 shapes, and each of them would be a view of its own in every list. The numbers are in src/faces/Picture.tsx.
# pale: what somebody else has, with less colour. How much of it is seen through is up to the screen.
set -euo pipefail
cd "$(dirname "$0")/../src/faces/art"; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT; rm -f ./*.webp
for f in *.svg; do
  id=${f%.svg}
  for n in 128 256 512 880; do rsvg-convert -w $n -h $n "$f" -o "$tmp/a.png"; cwebp -quiet -lossless -z 9 "$tmp/a.png" -o "$id-$n.webp"; done
  sed -E 's|^(<svg[^>]*>)|\1<filter id="pale" x="0" y="0" width="1" height="1" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values=".55"/></filter><g filter="url(#pale)">|; s|</svg>$|</g></svg>|' "$f" > "$tmp/pale.svg"
  for n in 256 512; do rsvg-convert -w $n -h $n "$tmp/pale.svg" -o "$tmp/a.png"; cwebp -quiet -lossless -z 9 "$tmp/a.png" -o "$id-pale-$n.webp"; done
done
du -ch ./*.webp | tail -1
