#!/bin/sh
# A copy, so that a build doesn't change the program while it runs. Docker on a Mac may show a new folder only partly at first,
# so this looks at the list the build wrote, and tries again until everything is there
whole() { [ -s /var/stage/app/list ] && while read -r f; do [ -f "/var/stage/app/$f" ] || return 1; done < /var/stage/app/list; }
# Two minutes at most: often at first, then every two seconds, because Docker may be busy with something else
i=0; until rm -rf /var/stage/app; cp -r /var/stage/c/app /var/stage/app 2>/dev/null; whole; do
  i=$((i + 1))
  [ $i = 20 ] && echo "Docker doesn't show every file of the program yet. This waits up to two minutes for it"
  [ $i = 75 ] && { echo "The program isn't complete in this container: $(find /var/stage/app -type f 2>/dev/null | wc -l) of $(wc -l < /var/stage/c/app/list 2>/dev/null || echo "an unknown number of") files are there. Docker may only be slow to show them, so start it again first. If that doesn't help, run tools/stage/stage.sh build"; exit 1; }
  if [ $i -lt 20 ]; then sleep 0.5; else sleep 2; fi
done
exec dotnet /var/stage/app/Movo.Stage.dll front "$@"
