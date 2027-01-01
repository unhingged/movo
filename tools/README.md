# Tools

The stage is the real movo, filled with exactly what the prototype shows, so that a comparison finds only real differences. Every program and site around it is made up and runs inside the stage. Nothing reaches the internet.

It needs Docker, the .NET SDK, Node and Playwright. If Playwright isn't in `web/node_modules`, say where it is:

    export MOVO_PLAYWRIGHT=/path/to/playwright-core

## One command each

| | |
|---|---|
| Start | `tools/stage/stage.sh up` |
| Reset | `curl -X POST localhost:6700/stage/world/home` |
| Compare how it looks | `node tools/look.mjs tools/stage/pages.json /tmp/look` |
| Compare what it does | `node tools/cases.mjs` |
| Compare how it moves | `node tools/moves.mjs` |
| Measure whether pages stand in the middle | `node tools/middle.mjs` |
| Press quickly on a slow line | `node tools/quick.mjs` |
| Update an older movo with 2,000 films, and see whether it is usable right away | `node tools/update/usable.mjs <new image> [old image]` |
| Stop | `tools/stage/stage.sh down` |

To look around yourself, open http://localhost:6700/stage/world/home in a browser, and then http://localhost:6700/stage/as/nora?to=/ to be the owner.

`up 2` starts a second stage on 6710, for two runs side by side. `look.mjs`, `cases.mjs` and `moves.mjs` take names at the end to run only those: `node tools/cases.mjs rq-series`. `cases.mjs --webkit` runs the real app in Safari's engine. `motion` differs there in one thing: the tilt of a poster ends at another moment.

`moves.mjs` checks two things and says "ok" or what is missing, in one line each. On a page, everything that can glide, come and go in the prototype (it has a `data-k` there) needs a `data-k` in movo too. After a press, the same things have to move, and nothing may move with reduced motion. A name can end with a star: `node tools/moves.mjs 'title*' title` looks at every title page and presses through opening and closing one. All of it takes about two and a half minutes, one part less than one. The presses are listed at the top of the file. Add yours there.

`quick.mjs` presses two or three things one right after the other while every answer takes two seconds, and then asks movo whether it has all of them. A page that sends back a list as it last showed it takes the first press back, and on a fast line nobody notices. Its tests are in `tests/quick`. Whoever adds a switch, a chip or a list that counts at once adds one there.

## After a change

| | |
|---|---|
| `stage.sh web` | Builds only the pages. Reload to see them. Nobody is disturbed. It refuses when the contracts or addresses changed since the last server build, because the older server would drop the new fields without a word |
| `stage.sh build` | Builds the server too and restarts the stages that run. It waits up to 90 seconds for a quiet moment in each |
| `stage.sh check` | Do the programs answer, is the free space right, and does a request get ready? `up` and `build` do this at the end |
| `stage.sh copy <folder>` | Copies the finished build, for a stage of your own that no build ends |
| `stage.sh log [port]` | What the stage writes |

A part that doesn't compile right now is taken as it was when it last did, and the terminal says so. Read those lines before you trust a result.

## Addresses

Everybody who opens a world gets one of their own, held by a cookie. 6700 has up to nine and 6710 up to four. A world starts when somebody needs it, which takes a few seconds, and ends after 3 minutes without use, or 30 minutes while a page of it is still open. When Docker has less than 700 MB left, no new one starts, and below 500 MB an unused one ends after 30 seconds. That keeps Docker's memory free: each takes about a third of a gigabyte. A running world is given to the next one when nobody has used it for 6 seconds, or for 5 minutes with a page open. When none is free, the next one waits up to 20 seconds.

| | |
|---|---|
| `/stage/world/home` | A world of the prototype: `fresh`, `home` or `trouble`. Nobody is signed in yet |
| `/stage/case/rq-series` | What a use case begins with, signed in and on its page |
| `/stage/as/nora` | Signs in: `nora` owns it, `aron` and `lili` are members, `mate` is a viewer |
| `/stage/go/title?id=dune` | Opens a screen by the prototype's name. `/stage/path/...` only answers the address |
| `POST /stage/time/5` | Five steps of time, as the prototype counts them. Downloads run and movo looks around |
| `POST /stage/clock/90` | 90 minutes pass at once |
| `POST /stage/break/qbittorrent` | Breaks something, and `/stage/mend/qbittorrent` repairs it. With `?settle=false` both answer before movo can notice |
| `POST /stage/owner` | The owner's link and code, as `movo new-password owner` prints them |
| `/stage/letters`, `/stage/pushes` | The emails and phone messages movo sent |
| `/stage/files?path=/media` | What is on the made-up disks. Two paths with the same `id` are one file |
| `/stage/state` | What is filled, the time in it, and what the download apps hold |

`world` and `case` open the page with GET, and answer `{ "path": "/requests/r1" }` with POST.

What can break: `qbittorrent`, `sabnzbd`, `jellyfin`, `tmdb`, `slow` (its answers take 400 ms, or `?free=800`), `mail` (no emails left today), `sharing` (nobody shares the downloads), `disk` (full, with `?path=/ssd&free=0.5`), `gone` (a disk that isn't there, with `?path=/ssd`), `site` and `key` (an indexer that is silent or refuses the key, with `?path=northlight.example`). `/stage/mend/data` belongs to the use case `data-folder`.

## Good to know

- The paths read like the prototype's, such as `/media/Movies` and `/ssd/unfinished`. They can't exist on a Mac, so the stage runs in Docker and gives every world disks of its own, with the right sizes and free space. A film there is as large as it says and takes no room.
- A world begins at the prototype's own moment, 27 December 2026, 19:40, and its clock runs from there. Downloads and movo's own rounds don't: they move only with `/stage/time`. Pages show the time as UTC like the prototype. Pages from your own Vite don't get that clock, so their times can differ.
- The posters and episode pictures stay in `prototype/demo`. The stage keeps its copy in `~/Library/Caches/movo-stage`, never in the project.
- `stage/pages.json` lists every web screen and use case with its real address. The use cases that begin inside a sheet or outside movo are named at its top. Their tests in `tests/cases` compare them.
- `down`, `up` and `build` are for everybody who uses these stages. Ask before you stop them.
