#!/bin/sh
# Starts an image of movo again and again, each time with an empty folder, and asks for its page. Something that only sometimes stops a start is easy to miss.
#   sh install/test/starts.sh <image> [rounds, 10 when nothing is said]      Uses the port 6707, or the one in PORT. Its container is called movo-starts.
set -eu
image=$1 rounds=${2:-10} port=${PORT:-6707} slowest=0 round=1
trap 'docker rm -f -v movo-starts > /dev/null 2>&1 || true' EXIT
while [ "$round" -le "$rounds" ]; do
  docker run -d --name movo-starts -p "127.0.0.1:$port:6686" "$image" > /dev/null
  began=$(date +%s) ready=
  while [ $(($(date +%s) - began)) -lt 60 ]; do
    curl -fsS -m 5 -o /dev/null "http://127.0.0.1:$port/live/ready" 2> /dev/null && curl -fsS -m 5 "http://127.0.0.1:$port/" | grep -q '<div id=' && { ready=yes; break; }
    sleep 0.2
  done
  took=$(($(date +%s) - began))
  [ -n "$ready" ] || { echo "Start $round: no answer in $took s"; docker logs movo-starts; exit 1; }
  if docker logs movo-starts 2>&1 | grep -E '^(fail|crit)|Unhandled'; then echo "Start $round: it answers, and something went wrong in its log"; exit 1; fi
  [ "$took" -le "$slowest" ] || slowest=$took
  docker rm -f -v movo-starts > /dev/null
  round=$((round + 1))
done
echo "$rounds starts, the slowest answered after $slowest s"
