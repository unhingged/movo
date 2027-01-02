# Tests

Every change runs through all tests that a computer from GitHub can do. A version is only published when all of them have passed. This page says which tests there are, how you run them yourself, and what GitHub does.

No test asks a real site. TMDB, OpenSubtitles, the sites with torrents and the downloads are all made up, in [server/Movo.Fakes](../server/Movo.Fakes) and [install/test/outside.py](../install/test/outside.py). Nothing needs a key.

## On your own computer

You need .NET 10, Node 24 and ffmpeg. For the last two parts you also need Docker.

```sh
npm ci --prefix web
npm ci --prefix tools/browser
node tools/browser/node_modules/playwright-core/cli.js install --only-shell chromium
export MOVO_PLAYWRIGHT="$PWD/tools/browser/node_modules/playwright-core"
node tools/stage/pictures.mjs        # draws posters and stills. The real ones belong to their films and aren't in the repo
```

| What | How |
| --- | --- |
| The server, all parts | `dotnet test movo.slnx` |
| One part of it | `dotnet test server/tests/Movo.Requests.Tests` |
| What is written down: the contracts for the web app, and what this version saves | `server/tests/written.sh` |
| The web app: types, build, pages | `npm run --prefix web check`, `npm run --prefix web build`, `node web/tests/all.mjs` |
| The use cases, in the prototype and in the real movo | `tools/stage/stage.sh up`, then `node tools/cases.mjs`. [tools/README.md](../tools/README.md) says more |
| The image: does it start, and does its ffmpeg work | `docker build -f install/docker/Dockerfile -t movo:try .`, then `install/test/films.sh movo:try` and `install/test/starts.sh movo:try` |
| An update from the version that is published now | `node install/test/image-update.mjs <scratch folder> movo:try` |
| How people install it | [install/README.md](../install/README.md#tests) lists all of these |

- Four tests of the downloads need a real qBittorrent or Jellyfin, and leave themselves out without one. The tests about release names need `MOVO_NAMES`, the path of a built `Movo.Indexers.dll`.
- The tests called `LargeTests` measure how fast movo is. Run nothing else beside them.
- With `MOVO_SAVES_LATE=150`, what TMDB says comes into the database 0.15 seconds later than usual, as on a busy computer. Run `Movo.Catalogue.Tests` with it after a change to anything that reads titles from the database.
- In a container, set `DOTNET_RUNNING_IN_CONTAINER` to nothing. Otherwise movo behaves as it does in its own image, and some tests about people expect a normal computer.
- On Linux, movo in its image is user number 1000. If you are somebody else, put `install/test/as-1000.sh` in front of `docker.mjs` and `bundle.mjs`.

## On GitHub

[test.yml](../.github/workflows/test.yml) runs for every pull request, for every change on `main`, and before a version is published. Its jobs run next to each other:

| Job | What it does |
| --- | --- |
| Server | Each part of the server with its tests, in eight groups. One of them is only for speed, and in another one movo saves late on purpose. The page of the run says how many passed, and which ones were left out and why |
| What is written down | Writes `web/src/api/types.ts` and the stored shape of this version anew, and compares them with the repo |
| Web app | Types, build, and every test in `web/tests` |
| Use cases | The steps of `tests/cases` in the prototype and in the real movo, in four parts |
| Image | Builds the image on an Intel or AMD computer and on an ARM one, and starts each ten times |
| Update of the published version | Fills the newest published movo with people, settings, requests and a library, and updates it to the image of this run |
| Docker and its compose file | First start, restart, a new version and back, wrong rights, a new password |
| With the other programs | `bundle.yaml` and `windows.yaml` with the real qBittorrent, SABnzbd and Jellyfin |

A tag such as `v0.1.0` starts [image.yml](../.github/workflows/image.yml). It runs all of these first. Then it publishes the two images that were tested, byte for byte, and builds nothing again. The tag and `Directory.Build.props` have to name the same version.

If a test fails on GitHub, look at the end of its log first. The use cases also keep a picture of the page for three days.
