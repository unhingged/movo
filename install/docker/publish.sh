#!/bin/sh
# Publishes images that were built and tested before, byte for byte: nothing is built here.
#   sh install/docker/publish.sh <folder with movo-amd64.tar and movo-arm64.tar> <where, such as ghcr.io/unhingged/movo> <version>
# Each file is what "docker buildx build --output type=docker,dest=..." wrote. Both get in first without a name, and then the version and "latest" point to the two of them.
# Needs skopeo, jq and docker buildx. For a trial at a registry on this computer: PLAIN=yes
set -eu
from=$1 image=$2 version=$3 all= room=$(mktemp -d)
trap 'rm -rf "$room"' EXIT
for tar in "$from"/movo-*.tar; do
  name=$(basename "$tar" .tar); mkdir "$room/$name"; tar xf "$tar" -C "$room/$name"
  digest=$(jq -er 'if (.manifests | length) == 1 then .manifests[0].digest else error("there should be one image in it") end' "$room/$name/index.json")
  skopeo copy --quiet --preserve-digests ${PLAIN:+--dest-tls-verify=false} "oci:$room/$name" "docker://$image@$digest"
  echo "$name is $digest"; all="$all $image@$digest"
done
[ "$(echo $all | wc -w)" -eq 2 ] || { echo "There should be two images in $from, for Intel and AMD and for ARM."; exit 1; }
docker buildx imagetools create -t "$image:$version" -t "$image:latest" $all
# What people get now has to be exactly those two
for tag in "$version" latest; do
  found=$(docker buildx imagetools inspect --raw "$image:$tag" | jq -r '.manifests[].digest' | sort); wanted=$(for i in $all; do echo "${i#*@}"; done | sort)
  [ "$found" = "$wanted" ] || { echo "$image:$tag has other images in it than the ones that were tested:"; echo "$found"; exit 1; }
  echo "$image:$tag is there, for $(docker buildx imagetools inspect --raw "$image:$tag" | jq -r '[.manifests[].platform | .os + "/" + .architecture] | join(" and ")')"
done
