#!/bin/sh
# Whether ffmpeg and ffprobe work in an image of movo: they make a second of film with sound, and read it.
#   sh install/test/films.sh <image>
set -eu
of=$(docker image inspect "$1" --format '{{.Os}}/{{.Architecture}}')
docker run --rm --network none --platform "$of" --entrypoint sh "$1" -euc '
  cd /tmp
  ffmpeg -v error -f lavfi -i testsrc2=s=320x180:r=24:d=1 -f lavfi -i sine=d=1 -c:v libx264 -pix_fmt yuv420p -c:a aac film.mp4
  found=$(ffprobe -v error -show_entries stream=codec_name -of csv=p=0 film.mp4 | tr "\n" " ")
  [ "$found" = "h264 aac " ] || { echo "ffprobe found: $found"; exit 1; }
  ffmpeg -hide_banner -filters 2>/dev/null | grep -q " zscale " || { echo "ffmpeg has no zscale, and films in HDR need it"; exit 1; }
'
echo "$1 ($of): ffmpeg and ffprobe work"
