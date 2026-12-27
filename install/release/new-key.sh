#!/bin/sh
# Makes the key that signs releases, once: install/release/new-key.sh ~/somewhere/safe/movo.key
# The private half stays there and never comes into this folder. The public half goes into every movo from then on.
set -eu
[ $# -eq 1 ] || { echo "Say where the private half goes: $0 <file>"; exit 1; }
[ ! -e "$1" ] || { echo "$1 is already there. With a new key, no movo that is installed today would take another update."; exit 1; }
umask 077
openssl genpkey -algorithm EC -pkeyopt ec_paramgen_curve:P-256 -out "$1"
openssl pkey -in "$1" -pubout -out "${MOVO_PUB:-$(dirname "$0")/movo.pub}"
echo "Done. Keep $1 in two safe places. Without it no movo can be updated by its button."
