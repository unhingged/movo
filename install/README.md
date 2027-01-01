# install: how movo gets onto a computer, starts, and is updated

| Folder | What |
| --- | --- |
| `docker/` | The image, the compose file people copy, one with qBittorrent, SABnzbd and Jellyfin (`bundle.yaml`), and one with a proxy in front |
| `desktop/` | On hold: for now movo only comes for Docker. Windows and Mac: the setup window, the icon by the clock, the service, what people read about them, and the list to try on a real Windows and a real Mac |
| `release/` | The key, and the files of a release |
| `site/` | The page "Get movo", for the website. `node install/site/sync.mjs` takes the look from the prototype and checks that it shows the compose file from `docker/` |
| `test/` | The tests that start real programs |

## The parts

**The server** (`Movo.Server`) is the whole program. In Docker it is the first and only process.

**The keeper** (`Movo.Server keep --home <folder>`, code in `server/Movo.Keeper`) is what the Windows service and the Mac's background service start. It starts movo, starts it again when it ends, and tries out new versions. In Docker, Docker does that work.

**The data folder** looks after itself at every start (`server/Movo.Base/Core/Care.cs`). A newer movo than last time first copies to `before/` what it can't make or fetch again: the database, the keys and a few small things. Pictures, previews and pieces of films stay where they are. Meanwhile its port answers 503 "updating", with a page that opens movo by itself, and its log says how far it is. An older one puts that copy back, and moves what the newer one had to `after/`. After the copy the database grows to what the newer one needs (`Growth.cs` next to it), all of it or nothing. Each step may be the last one before the power fails, and the next start goes on from there. When movo may not write there, it starts all the same: every address under `/api` answers with the reason and how to put it right, and it goes on by itself once that is done.

**The image** is Ubuntu 24.04 with .NET and with Ubuntu's own ffmpeg. It was Alpine until 0.2.0. What NVIDIA lends a container needs Ubuntu's C library, so Alpine can't use such a card. Intel's drivers are only in the image for amd64, because Ubuntu has no others. The data of an older movo stays as it is.

How movo ends: `0` finished, `75` a new version is ready, `76` the port is taken. `GET /live/ready` answers 200 when the database answers and its tables fit this version. Docker's health check and the keeper ask it.

## The installed folder

| | Windows | Mac |
| --- | --- | --- |
| Program, never changed by an update | `C:\Program Files\movo\server` | `movo.app/Contents/Resources/server` |
| `movo.json` (data, port), `run/`, `versions/` | the same folder | `/Library/movo` |
| Data | `C:\ProgramData\movo` | `/Library/Application Support/movo` |

`versions/journal.json` says at each moment what the next start has to do. `run/tray.json` holds the key for the menu, new at every start. Only the account that installed movo and administrators may read it. `log/start.log` in the data folder has what the keeper did and what movo wrote in its window, also the code for the first account.

## An update, step by step

1. movo asks for the newest release once a day, at `Outside:Releases`. It believes only `release.json` with a signature that fits the key inside this movo, and only when it names the same version as the release.
2. Somebody presses Update. movo makes a backup. If that fails, nothing else happens.
3. It downloads the new version next to the old one, and checks its size and its SHA-256 against the signed list. Anything else is thrown away.
4. It writes the journal and ends with 75. The keeper copies the whole data folder and starts the new version on trial: people can look around, but nothing they change would be saved, so movo says so.
5. The new version has to answer four times in a row, with its own number, within three minutes. Then the keeper says go, and the copy is deleted.
6. If not, the old version starts again and puts the data back. The Server page says why. A version gets two tries, so a power cut doesn't count against it.

What it can't do: change the keeper that is running. A release that needs a newer one says `"keeper": 2`, and then movo asks for the installer.

In Docker the image is changed from outside, so steps 2 to 6 are the data folder's own: the copy in `before/` stays for a week, and one changed line goes back.

## The key, once

movo only believes a new version that is signed with movo's key. Whoever is responsible for releases makes it, on their own computer:

1. `install/release/new-key.sh ~/somewhere/safe/movo.key`. The folder has to be outside this project, and not in one that is synced or shared. The script refuses to write over a key.
2. Put a second copy of `movo.key` into a password manager. Whoever has it can sign a version that every movo believes. If it's lost, no movo that runs today hears of a new version again.
3. Commit `install/release/movo.pub`. It isn't secret, and it goes into every movo that is built from then on.

A movo that was built without `movo.pub` asks nobody. Its Server page says that it can't check, and leads to the versions on GitHub. Tests bring a key of their own with `Updates:Key`, and set `Outside:Releases` to this computer.

## Docker on Windows: a limit for its memory

Docker Desktop runs in WSL 2 there, and WSL 2 keeps the files it has read in memory. On a computer with 16 GB it held 12.4 GB, 8.6 of them only such files, and movo became very slow. So whoever runs movo on Windows sets a limit once, only for Docker with WSL 2:

1. Write `[wsl2]` and below it `memory=6GB` into `%UserProfile%\.wslconfig`. That is for a computer with 16 GB. The file isn't there by default.
2. Quit Docker Desktop.
3. Type `wsl --shutdown`. It stops every container and every other Linux in WSL for a moment, because the file is only read at the start.
4. Open Docker Desktop again. `docker info | findstr Memory` shows the limit.

For people it stands in the [README](../README.md#leave-windows-enough-memory), step by step. What the file can say: [Microsoft's page](https://learn.microsoft.com/windows/wsl/wsl-config#wslconfig).

## A release for Docker

1. Give `Directory.Build.props` the new number, say 0.2.0, and write down what this version saves with the command below. Write its release notes into `CHANGELOG.md`, above the others: what is new and what is fixed, in words for the people who use movo. Commit all three. Without the notes a test fails.
2. Tag that commit `v0.2.0` and push the tag. GitHub builds the image and publishes it.
3. **Wait until the workflow "Image" is finished.** Otherwise people hear of an image that isn't there yet. Then make the release on GitHub with the same notes as in `CHANGELOG.md`.
4. Write `news.txt`: what is new, in one to six lines of up to 120 letters. People read exactly these.
5. `MOVO_KEY=~/somewhere/safe/movo.key install/release/make.sh 0.2.0 out/0.2.0 news.txt docker`. It takes a second, builds nothing, and writes `release.json` and `release.json.sig`.
6. On GitHub, make a release for the tag `v0.2.0`, attach both files, and only then publish it. Not as a draft or a pre-release: movo reads the latest release.

Every movo with the key says so within a day, or at once when somebody presses "Check again".

The command for step 1. From then on every change is tried with what this version saves, so that nobody loses anything at a later update:

```sh
MOVO_STORED=write dotnet test server/tests/Movo.Whole.Tests --filter This_version_is_written_down     # two new files in server/tests/Movo.Whole.Tests/Stored
```

## A release with programs for Windows and Mac

These are on hold. Without the word `docker` at the end, `make.sh` builds the programs too:

```sh
MOVO_KEY=~/somewhere/safe/movo.key install/release/make.sh 0.2.0 out/0.2.0 news.txt
node install/desktop/build.mjs windows out/0.2.0/win-x64 out/0.2.0      # movo-setup.exe, on Windows
node install/desktop/build.mjs mac out/0.2.0/osx-arm64 out/0.2.0        # movo.dmg, on a Mac
docker buildx build --platform linux/amd64,linux/arm64 -f install/docker/Dockerfile --build-arg VERSION=0.2.0 -t ghcr.io/unhingged/movo:0.2.0 -t ghcr.io/unhingged/movo:latest .
```

The zips, `release.json`, `release.json.sig`, `movo-setup.exe` and `movo.dmg` go to a release with the tag `v0.2.0`. With the first one, take `data-out="no"` out of `site/index.html`.

Signed programs need two accounts that cost money: without a certificate Windows warns about `movo-setup.exe`, and without Apple's notarization a Mac refuses to open `movo.app` at first. Both are decisions for the owner.

## Tests

GitHub runs some of these by itself: [docs/tests.md](../docs/tests.md).

```sh
dotnet test server/tests/Movo.Updates.Tests             # the data folder, the keeper, releases, the menu's key, movo's own start
node install/test/release.check.mjs                      # both scripts for the key and the release, with a key that is thrown away
node install/test/update.mjs <scratch folder>           # real updates with made-up releases, and 24 power cuts. Ports 6707 and 7707, four minutes
node install/test/docker.mjs <scratch folder>           # the image and the compose file in Docker: rights, restart, crash, updates, going back, both kinds of processor. Port 6707
node install/test/proxy.mjs <scratch folder>            # the compose file with Caddy in front. Port 6707
node install/test/pages.mjs <scratch folder> docker     # the real pages in a browser: setup, restart, the update from the Server page, a page that was open before it, and going back
node install/test/copying.mjs <scratch folder>          # movo restarts, stops and loses its power while it copies a film to another disk, and it knows names with accents
node install/test/filed.mjs <scratch folder>            # movo knows its own films again when they have other file numbers, after a restart and while it runs. Two minutes
node install/test/bundle.mjs <scratch folder>           # bundle.yaml with the real qBittorrent, SABnzbd and Jellyfin, from an empty folder to films in Jellyfin. No way out for any of them. Ten minutes
node install/test/image-update.mjs <scratch folder> <image>   # the version that is published now, with people, settings, requests and a library in it, updated to this image, and back. Port 6707
node tools/update/usable.mjs <image>                    # the same with 2,000 films and a slow disk: is movo usable right away, also while a backup is made, with little memory and on a busy computer? Ten minutes, 3 GB of disk. Ports 6709 and 6710
install/test/starts.sh <image>                          # ten starts with an empty folder each. Port 6707
node install/test/own.check.mjs                         # no test deletes anything that it hasn't made itself
node tools/cases.mjs install-docker install-windows install-mac port-taken
```

The scratch folder may be any folder but your home, the whole disk or this project. A test makes a folder of its own in it, called `movo-test-…`, and deletes nothing else (`test/own.mjs`). `movo-test-built`, `movo-test-film` and `movo-test-pictures` stay for the next run.

They all use the port 6707 and a container called movo, so one after the other: a second one says so and stops before it touches anything. With another name in `MOVO_IMAGE`, a run builds and uses an image of its own. `proxy.mjs`, `pages.mjs`, `copying.mjs` and `filed.mjs` need the image that `MOVO_KEEP=1 node install/test/docker.mjs` leaves behind. `pages.mjs` builds the web app twice into `server/Movo.Server/wwwroot`, so run it from a copy of the source. The pages need `MOVO_PLAYWRIGHT`, as `tools/cases.mjs` does. Without `docker` it also runs movo the way Windows and Mac do.

Every movo that a test starts gets the lock from `test/alone.mjs`: a proxy where nobody listens, and in Docker no name server either. So nothing outside this computer is ever asked. A new test uses it too.
