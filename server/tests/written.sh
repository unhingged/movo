#!/bin/sh
# Three things are written down in the repo and have to fit the code: what the server says to the web app, what this version of movo saves, and which tests GitHub runs.
#   sh server/tests/written.sh      Writes both anew and compares. Needs git and dotnet. What it wrote stays, so "git diff" shows what is new.
set -eu
cd "$(dirname "$0")/../.."
bad=0 stored=server/tests/Movo.Whole.Tests/Stored

dotnet run --project server/Movo.Types > /dev/null
if [ -n "$(git status --porcelain -- web/src/api/types.ts)" ]; then echo "web/src/api/types.ts doesn't fit the contracts. Run: dotnet run --project server/Movo.Types"; git --no-pager diff --stat -- web/src/api/types.ts; bad=1; else echo "web/src/api/types.ts fits the contracts"; fi

version=$(sed -n 's/.*<Version[^>]*>\([0-9.]*\)<.*/\1/p' Directory.Build.props)
grep -q "^ARG .*VERSION=$version\b" install/docker/Dockerfile || { echo "Directory.Build.props says movo $version, and install/docker/Dockerfile says something else."; bad=1; }

# What people have on their disks never changes afterwards. So once a version is out, its files are only read, and the code may be ahead of them until the version goes up
out=$(git ls-remote --tags "${MOVO_REPO:-https://github.com/unhingged/movo}" "refs/tags/v$version" "refs/tags/v$version^{}" | cut -f1 | tail -1)
if [ -n "$out" ] && [ "$out" != "$(git rev-parse HEAD)" ]; then
  if [ -f "$stored/$version.sql" ] && [ -z "$(git status --porcelain -- "$stored")" ]; then echo "movo $version is out already, and what it saves is written down"; else echo "movo $version is out already. What it saves has to be in $stored, and as it was."; bad=1; fi
else
  rm -f "$stored/$version.sql" "$stored/$version.json"
  MOVO_STORED=write dotnet test server/tests/Movo.Whole.Tests --filter This_version_is_written_down --logger "console;verbosity=quiet"
  if [ -n "$(git status --porcelain -- "$stored")" ]; then echo "What movo $version saves isn't written down as it is now. Keep the files that this wrote in $stored."; git --no-pager diff --stat -- "$stored"; bad=1; else echo "What movo $version saves is written down"; fi
fi

for project in server/tests/*.Tests; do
  name=${project##*/Movo.}; name=${name%.Tests}
  grep -Eq "^ +- parts: .*\b$name\b" .github/workflows/test.yml || { echo "The tests of $project don't run on GitHub. Add $name to .github/workflows/test.yml."; bad=1; }
done
exit $bad
