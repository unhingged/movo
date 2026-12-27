# 1:1 like the prototype

The owner, on 2026-12-27: "it should look 1:1 to it." The prototype (`prototype/try.html`, code in `prototype/demo/`) is what they approved. A difference is a fault, also when it seems an improvement.

## What has to be the same

- Pages, menu, order of everything on a page, words, sizes, spaces, colours, icons, tags, empty pages, sheets and questions, messages after a press, and what a press leads to.
- At 1440, 900 and 420 wide, in light and dark.
- Movement: what moves, how long and with which curve (`prototype/demo/motion.css`, `motion.js`, and the use case "See how movo moves"). Reduced motion too.
- For every role: owner, admin, member, viewer.

## What may differ

- Links are real links (`a` instead of `button`), and there are labels for screen readers. Nobody sees that.
- Data: other titles, paths, times. A longer path may wrap.
- Something the prototype only pretends. Never show what isn't true. If a part can't be real yet, leave that part out, keep the rest of the page as it is, and name it in your report.
- States the prototype doesn't have. Build them from its pieces.
- Rules about who may do what stay as they are on the server.

Think something should differ all the same? Build it like the prototype and write your idea in the report.

## How to compare

    export MOVO_PLAYWRIGHT=/path/to/node_modules/playwright-core
    node tools/look.mjs my-pages.json my-folder [name ...]

The head of `tools/look.mjs` explains the file. It opens a screen of the prototype and a page of the real app at the same size, writes a picture (left the prototype, right the real app, below what differs in red) and lists words, order, parts, styles and sizes that differ. A page takes about a second. `press` opens sheets and presses through a flow. Look at every picture yourself too.

`?case=ID` opens a use case of the prototype, `?world=home&screens=web:nora:requests` any screen. People: nora (owner), aron and lili (members), mate (viewer). The use cases are in `Movo.cases`.

The menu and the frame belong to the web base (`web/src/App.tsx`, `web/src/kit/`, `web/src/styles/`). If a difference comes from there, tell the web base agent through the main session, and don't work around it in your own styles. Ignore differences in the menu until then.

## Features and tests

The owner, the same day: "all feature should match", "make tests so once I come back everything is working just fine". So looks aren't enough: every web use case has to do in the real app what it does in the prototype, with real work behind it.

Every use case gets one test, `tests/cases/<id of the use case>.mjs`. `tools/cases.mjs` runs its steps in the prototype and in the real app. The head of that file explains the steps, and `tests/cases/rq-series.mjs` is an example.

    node tools/cases.mjs --proto rq-series    # while you write it: only the prototype
    node tools/cases.mjs rq-series            # both, against the stage

- Go through the whole use case, to its end, with what the prototype's own text under the title says you can do there. Look (`t.look`) at every step where the page changes. A test that only opens a page isn't a test.
- Behind `if (t.real)` ask the server or look at the files whether it really happened: the request is approved, the file is in its folder, the email arrived at the made-up Resend.
- Never weaken a test to make it pass. What differs for a good reason goes into `tests/cases/_known.json` with that reason, and into your report.
- What the prototype only pretends, but could be real, becomes real.

Both tools open a world of their own in the stage for every page and every test, sign in there, and start again when the stage gave that world to somebody else. In `pages.json` say `"world": "home"` with `"as": "/stage/as/nora"`, or only `"case": "rq-series"`. "COULD NOT COMPARE" is never a difference and never a pass.

Two stages run for everybody: http://localhost:6700 (nine worlds) and http://localhost:6710 (four). Please start no others, because Docker's memory is nearly full. `tools/stage/stage.sh web` puts new pages on the shared stage (port 6700) without disturbing anybody. `up`, `build` and `down` restart both for everybody and end the tests that run at that moment, so build the server only when you need it there, and never several times in a row. A page that differs in the real app only because the prototype opened it directly has a Back there: `tools/cases.mjs` ignores that, and in `pages.json` walk there with `press`.

A body that lacks a field which isn't optional gets 400 "movo didn't understand that.", and anything unexpected gets 500 with the code "broke". So a page has to send every field, and a field that may be missing is `string?` or has a default in its contract.

The stage (`tools/stage`) gives the tests: `POST /stage/case/<id>` fills the data, signs in and answers `{ "path": "/requests/r1" }`; `GET /stage/path/<view>?params` answers the address of a screen of the prototype; `GET /stage/as/<person>`; `POST /stage/time/<steps>` lets downloads run.

## Files that several parts change

`server/Movo.Base/Ports.cs`, `Events.cs`, `Contracts/`, `Core/Host.cs`, `server/Movo.Server/Program.cs`, `server/Movo.Fakes/StandIns.cs`, `web/src/slice.ts`, `web/src/slices.ts` and `web/src/api/client.ts` belong to everybody. On 27 December one agent's lines disappeared because another one saved an older copy of the whole file.

- Change only your own lines, with an exact replacement on the file as it is now. Never write the whole file, and never from a copy you read earlier.
- Look right after it, and once more before your report, whether your lines are still there. If they are gone, put them back and tell the main session.
- Only add. Renaming or removing goes through the main session.
- `server/Movo.Base` and `server/Movo.Fakes` have to compile after every save, because the tests of all parts are built on them. Write a new class before the lines that use it, and larger work in a new file that nothing uses yet.
- Tests run next to each other, also with those of other parts. So no test may measure the memory or the time of the whole program, and none may depend on how fast the computer is.
- Nothing of ours asks a service on the internet. In tests `NoNet.cs` sees to it, and a whole movo with one made-up `Outside` address reaches only this computer and the home network (`Alone.cs`). So give every movo that you start by hand at least one, for example `--Outside:Tmdb=http://127.0.0.1:9/`. Don't use `--listen any` on the owner's computer: macOS asks the owner about it.

## Done means

1. Every web use case of your part was pressed through in both, step by step, and compared at each step.
2. Every web use case of your part has a test that passes in both.
3. What the tool still lists is data, or it is in your report with the reason.
4. Your tests pass, `npm run check` is clean for your files, axe finds nothing, no console errors.
5. Your report has three lists: what you changed, what still differs and why, what you couldn't check.
