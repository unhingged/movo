# The server

C# on .NET 10, one SQLite file, one program. It is made of parts that know each other only through the base.

| Project | What it does | Its screens in `web/src/slices/` |
|---|---|---|
| `Movo.Base` | Host, accounts and sessions, database, settings, secrets, live updates, contracts, ports, events | |
| `Movo.People` | Setup, invites, signing in, new passwords, people | `people` |
| `Movo.Notify` | Notes, email through Resend, ntfy, health, backup, the settings page | `notify` |
| `Movo.Catalogue` | TMDB, discover, title pages, library folders and scanning | `catalogue` |
| `Movo.Indexers` | Sites, search, reading release names, quality | `indexers` |
| `Movo.Downloads` | qBittorrent, SABnzbd, Jellyfin, temporary folder, tags, checks, import | `downloads` |
| `Movo.Requests` | Asking, approving, the request page, and the engine that takes a request from yes to ready | `requests` |
| `Movo.Subtitles` | Finding subtitles at OpenSubtitles.com, checking, saving and moving them. It asks whoever sets movo up for a key, unless `MOVO_OPENSUBTITLES_KEY` brings one | `subtitles` |
| `Movo.Play` | Watching in movo itself: what plays on which screen, converting with ffmpeg (`Engine/`), the small pictures for looking for a place and the short pieces for the top of Home, both made while nobody watches (`Drawing.cs`), reading what is in each film once for the small signs on its page, where each person stopped, and signing in on a TV with a code. Nobody sees what somebody else watches, also not the owner | |
| `Movo.Updates` | Finds, checks and brings new versions, and the menu next to the clock ([how](../install/README.md)) | |
| `Movo.Keeper` | Starts movo on Windows and on a Mac, and goes back when a new version doesn't work. A mode of the server: `keep` | |
| `Movo.Fakes` | Tests: `TestApp`, `Fake`, stand-ins for the parts, and made-up outside services | |
| `Movo.Types` | Writes `web/src/api/types.ts` from the contracts | |

## A part

One class implements `IModule`: `Services`, `Tables` (its own tables only), `Endpoints` (under `/api`). The server finds it by itself.

- **Contracts** (`Movo.Base/Contracts/`): what the web sees. Records with enums, strings, numbers, booleans, `DateTimeOffset`, `DateOnly`, `IReadOnlyList`, `IReadOnlyDictionary<string, …>`. An endpoint returns a record or a list, never a bare string. After a change run the type generator.
- **Newer**: the apps also talk to a movo that is older than they are. A field that comes later gets `[Newer]`, and is optional in their types.
- **Ports** (`Ports.cs`): what a part may ask of another. **Events** (`Events.cs`): what it hears from it, through `Bus` and `IHandle<T>`.
- **Problem**: every error a person can act on, `throw new Problem("code", "What is wrong and what to do.", "field")`. It becomes 422 with `{ code, message, field }`.
- **Who may**: signed in by default. `.RunsMovo()` for the owner and admins, `.OwnerOnly()`, `.AllowAnonymous()`. A `Caller` parameter says who asks. Check what belongs to whom in the endpoint: a member never sees another member's things.
- **Live**: `live.Changed("downloads")` after a change, or `live.Tell(personId, "play")` when nobody else may know; the web asks again for every query whose key starts with it.
- **Kept in memory**: only what doesn't depend on who asks. `line.Watch("CatalogueTitles").Count` goes up with every change to that table, so nobody has to remember to throw the kept one away (`Movo.Catalogue/Shelf.cs`).
- **Loop**: work that repeats. Put the work in `Once`, so a test can call it.
- **Settings**: `await settings.Get<Naming>()`. **Secrets**: `secrets.Lock(key)` before anything secret is stored. A secret never goes back to a screen (`Secrets.Mask`), into a log, an error or a URL that is logged.
- **Proof** (`Proof.cs`): movo's lasting key, by which the apps know it before they send a sign-in. It is in the database and in every backup. It signs nothing but the answer to `POST /api/server/who`.
- **Outside services**: through `IHttpClientFactory`. Their address comes from the settings as `Outside:Name` with the real one as default, so a fake can take its place. As soon as one of them lies on this computer or in the home network, movo takes it for a trial and reaches nothing on the internet (`Alone.cs`). Every outside answer is untrusted: limit its size, expect nonsense, never follow it to another host with a secret.
- **Clock**: `TimeProvider`, never `DateTimeOffset.Now`.
- **Many at once**: a page asks the database about all of its rows in one question. `CountTests` fails when an address asks more often because there is more to show.
- **Tables** of an older movo grow into this one's by themselves (`Movo.Base/Core/Growth.cs`): a new table, column or index needs nothing, only a value to begin with where it may not be empty. A new name, another meaning or a new unique index needs a `HandStep` there. `StoredTests` fails when what a released version saved can't follow, and says what to do. What each version saves is in `tests/Movo.Whole.Tests/Stored`.

## Trying things

```sh
dotnet run --project server/Movo.Server                       # everything, on http://localhost:6686
dotnet run --project server/Movo.Server -p:Slices=People+Catalogue   # some parts, stand-ins for the rest
dotnet run --project server/Movo.Fakes -- --port 7700         # the services outside, made up
dotnet test movo.slnx                                         # all tests
dotnet run --project server/Movo.Types                        # web/src/api/types.ts, from the root folder
```

`--data /some/folder` keeps a database of its own. `--listen any` opens movo to the home network. `--proxy 172.18.0.0/16` names a proxy that isn't on the same computer; without it movo doesn't believe what that proxy says about https and visitors. `--Outside:Tmdb http://localhost:7700/tmdb/` points at a fake. `new-password owner` prints a link and a code for an owner who can't get in, also while movo runs.
