# movo for phones, tablets and TVs

One Expo project makes the app for iPhone, iPad and Android, and with `EXPO_TV=1` the one for Apple TV and Android TV. It talks to a movo in somebody's home and to nothing else.

## Rules

- **Nothing comes from Jellyfin or from apps made for it**: no code, packages, pictures or texts, and don't open their source code. Ideas are welcome. For how things are done, read the documentation of Expo, React Native for TVs, Apple and Google.
- The screens are 1:1 with the prototype: `prototype/phone.html` for the phone and the tablet, `prototype/tv.html` for the TV. It is one design. These drawings are for planning and aren't in the repository; [prototype/demo](../../prototype/demo) is. The drawings in `prototype/player/` are an older, second one and are not followed any more. Where the web app has fixed something since, its words win.
- What doesn't work yet is left out. No button that does nothing, and none greyed out.
- Nobody sees what somebody else watches. Addresses under `/api/play/s/` hold a secret: never write them, a token or a password into a log.
- Short plain sentences, sentence case, no em dashes. A person is "they".
- Everything that can be pressed is at least 44 high, has a name for screen readers, and works with a remote. Animations stand still with "Reduce motion" (`useCalm`). Text grows with the size set on the device.
- Plain http only to addresses inside a home (`src/api/address.ts`), everywhere else https.

## Folders

| Folder | What is in it |
|---|---|
| `src/api` | movo's API. `client.ts` (`api`, `useMe`, `runs`, `art`, `keep`, `useReach`), `session.ts` (who is signed in, in the device's safe), `door.ts` (signing in), `play.ts`, `live.ts`. Whether movo can be reached, and the search for it: `lost.ts` (when it asks, and which reason may be named, without a clock and without a device), `signs.ts` (what a device says), `reach.ts` (makes it run). `who.ts`: the lasting key of a movo. A sign-in goes to an address without https only after that address has shown it. Types come from `web/src/api/types.ts`: `import type { TitleView } from '@/api/types'`. |
| `src/look` | colours, text `T`, sizes, `Icon`, `useCalm`, `useLarge`, `useWide`, and the words for states (`say`), the same as in the web app |
| `src/kit` | button, row, group, shelf, card, grid, sheet, poster, field, note, small message, empty page, waiting. All of it on one screen: `/kit` |
| `src/opening` | the first moment: the two halves of the icon go apart, and the first page is between them. The written name with the head is there too. `drawing.ts` is written by `node scripts/icon/make.mjs`, like every picture in `assets`: the drawing itself is in `scripts/icon/drawing.mjs` |
| `src/lost` | what movo says while it can't reach its server, as in `prototype/reconnect.html`. The opening stays and speaks (`Speaks`), and from there lead other ways, another address and another movo (`Ways`, on Android over everything: `Sheets`). While somebody uses movo it is a small note (`Note`, on a TV `src/tv/Notes.tsx`). `words.ts` has every sentence, `was.ts` keeps the library to look at. `movo://kit-net` shows in a development app what a device really says |
| `src/faces` | people's pictures: the twelve regulars (`regulars.ts`), `<Face>` for a person anywhere, which shows the picture or the letter and closes the old one in a circle, and choosing one (`choosing.ts`). The drawings are in `art/`, and `scripts/faces.sh` makes finished pictures of them in a few sizes: thirty of those are drawn as quickly as thirty letters, thirty SVG drawings took about eight times as long. The ids are the same in the server and the web app, and a test compares them |
| `src/player` | `usePlayer` and `<Player>`: the picture and the subtitles, what to say when something is wrong (`tell`), the countdown to the next episode (`useComing`), sizes and speeds. For phone and TV alike. The buttons on top belong to the screens: those of the phone and the tablet are in `src/phone/player` |
| `src/shelf` | films on the Home Screen of an Apple TV: what stands there (`pick.ts`), the name in the corner of its picture (`cover.ts`), when it is renewed and when it goes (`shelf.ts`), and what Play and More Info open (`arrive.ts`) |
| `src/phone/routes`, `src/tv/routes` | the screens, one file each. Parts of a screen go next to it in `src/phone/<area>` or `src/tv/<area>`, never into `routes` |

A file `name.tv.tsx` takes the place of `name.tsx` in the TV build. `src/kit` knows both kinds of screen, so most screens need no such file. On a TV every number from the drawings goes through `px()`, because an Android TV has half as many points as an Apple TV.

`patches/` holds what we changed in packages of others, and `bun install` puts it in. For now that is expo-router alone: what a finger has to do so that a page goes back into its cover on an iPhone or iPad. From the left edge to the right it does at any speed. Only a row under the finger that was moved along goes back first, unless the finger begins at the very edge. Down, it does while the page is at its top: from the bar at any speed, and from anywhere else when the finger rested a moment before it moved or is quick from its beginning. Any other pull stretches the picture until the finger is lifted. `src/kit/pull.test.ts` runs that rule with made-up fingers, on a Mac only, because it's written in Swift. The numbers for that are together in `src/kit/Opens.tsx`, so changing them needs no new build of the native part. The patch finds UIKit's own pull by its name, `com.apple.UIKit.ZoomInteractiveDismissSwipeDown`. If a new iOS names it differently, a pull from the bar does nothing and a quick one from the page often only stretches the picture. Back and the swipe from the left edge go on working. No test can see that from here, so with every new iOS try it once: open a title from its poster and pull it down from the top right corner. With a new version of expo-router, make it again (`bun patch expo-router`); `src/kit/patched.test.ts` fails until then.

## Making a screen

1. Take a route from the list below. It is one file, and it is yours alone. Replace all of it.
2. Ask movo with `useQuery({ queryKey: ['requests', …], queryFn: () => api<…>('GET', '/requests') })`. Use the same first word in the key as the web app: the server's messages name it, and the screen renews by itself. Hooks for an area go into a new file, `src/api/<area>.ts`.
3. `<Page title="Requests" large onRefresh={…}>` around it, `<Load of={query}>` while it comes, `<Empty>` when there is nothing.
4. A sheet is a route in `routes/sheet/` and shows `<Sheet title ok onOk>`. Open it with `router.push({ pathname: '/sheet/ask', params: { id } })`.
5. Something that everybody needs is missing in `src/kit` or `src/look`? Add it in a new file there and export it. Don't change what others use without telling them.
6. Round corners are Apple's continuous curve on an iPhone, an iPad and an Apple TV. Write only the radius: `babel.config.js` says `borderCurve` beside it for these three, and cuts a box with a line all around so that the line follows the same curve (`overflow: 'visible'` if something has to stand out of it). `src/look/corners.test.ts` fails when something goes around it. Metro reads that file only when it starts. How round something is on an iPhone and an iPad stands in `CORNER` (`src/look/size.ts`), measured in Apple's own apps: `CORNER.card(22)`, `CORNER.cover(10)`, `CORNER.wide(16)`, `CORNER.sign(32, 9.6)`. The number in the brackets is what Android has. Something inside of a card is less round by its distance to it, `CORNER.card(14, -4)`, and a card around a cover is more round by it, `CORNER.cover(20, 10)`. The drawing has the same in `prototype/demo/corners.css`.

```tsx
const { playing, player } = usePlayer({ titleId, season, episode });   // it starts by itself, and stops when the screen goes
<Player playing={playing} player={player}>{/* your buttons: playing.toggle(), playing.skip(-10), playing.setSubtitle(id) */}</Player>
```

### The player of the phone and the tablet

`src/phone/player` has one file for each thing, so one can change without the others. The board `prototype/player.html` counts the same cases.

| File | What |
|---|---|
| `Host` | holds the film above all pages. So it goes on in the small window while somebody looks around. The route `/player` is only the empty, dark page under it |
| `Screen` | puts the parts together and knows the one thing that is open. `shape` says where the picture is: upright, lying, a tablet, small. `sizes` has all measures of the lying one, per platform |
| `Always` | What lies on the picture both ways round: the way out, the pills at the top, ten seconds and pause. When the device turns they stay the same pieces of glass and only move |
| `Across` `Upright` | what else lies over a film that lies: title, bar, menus, words. And the bar over one that stands. `Middle` is pause and ten seconds, `Bar` and `Peek` the bar and the small picture above the finger |
| `Menus` `Grown` | speed, sound and subtitles, each grows out of its own button |
| `Below` `Lies` `Episodes` `Chapters` | Info, episodes and chapters rise from below while the film goes on above |
| `Panel` `Halves` `Choices` `Finds` `When` | what stands under the picture while the phone is upright, and the lists that both use |
| `Fingers` `Dial` `levels` | pressing twice, pulling down to leave, pulling at the edges for brightness and loudness |
| `Shade` | the dark layer. It lies between the film and the subtitles, so it never makes them darker |
| `known` `useKnown` `Still` | a film that couldn't be opened: what the pages before know of it stands dimmed behind the message. What only an opened film knows is left out |
| `Locked` `Skip` `Next` `Say` `Jumped` `Wrong` `Airing` `Little` `turning` | lock, intro, next episode, what was said, a jump, what's wrong, AirPlay, the small window, how the phone may turn |

What lies over the film is made of `Over` from the kit: the device's own glass on an iPhone and iPad, a dark surface on Android, and a solid one wherever somebody wants less see-through. Clear glass only stands over the dark layer; what lies on the bare film is `thick`, or white words can't be read on snow. Upright it is the same: `Halves` and `Lone` are the switch and the button under the picture. Lists are content and have no glass.

A page keeps room for the small window by itself: `Page` asks `useLittleRoom()`, and a small message stands above it (`kit/sayat.ts`).
`modules/levels` is a small native module of our own: brightness on both systems, and the phone's own loudness on Android. An iPhone lets no app set that, so there the right edge changes how loud the film is, up to what the phone is set to.

### Routes of the phone and the tablet

The tabs are in `(tabs)`. Files in `(home,requests,downloads,library,search)` can be opened from every tab, and each tab keeps its own pile.

An Android phone has a frame of its own, as drawn: `src/kit/Droid.tsx` is the bar with the arrow and the large title, `src/phone/parts/Bar.tsx` the tabs with the search field, `src/kit/Question.tsx` what `ask()` shows. `<Page>` and `ask()` choose by themselves, so a page is written once.

| Address | File | What |
|---|---|---|
| `/` | `(tabs)/(home)/index` | Home: carry on, came for you, new, on its way, popular |
| `/requests` | `(tabs)/(requests)/requests` | Requests |
| `/downloads` | `(tabs)/(downloads)/downloads` | Downloads, only for who runs movo |
| `/library` | `(tabs)/(library)/library` | Library |
| `/search` | `(tabs)/(search)/search` | Search and genres |
| `/title/[id]` `/genre/[id]` `/request/[id]` | in every tab | a title, a genre, a request |
| `/inbox` `/account` `/devices` | in every tab | news, your account, signed-in devices |
| `/along` `/remote` | in every tab | films on this phone, steering the TV. Not in the first version |
| `/people` `/people/[id]` `/indexers` `/indexers/[id]` `/storage` `/storage-all` `/health` `/subtitles` `/browser` | in every tab | for who runs movo |
| `/player` | `player` | over everything: `titleId`, `season`, `episode`, `from`, and `name` for the case that movo can't open it |
| `/sheet/ask` `request` `filter` `playing` `subtitles` `person` `connection` `account` `tv` | `sheet/…` | sheets. `tv`: letting a TV in with its code |
| `/picture` | `picture` | after joining, for whoever got a picture |
| `/welcome` | `welcome` | after joining |
| `/door/…` | `door/` | made: first screen, ways, find, type, allow, sign-in, forgot, code, new, hello, name, pass, jellyfin. On a tablet the covers stay at the left (`src/phone/door/Covers.tsx`) |
| `/camera` | `camera` | made: the camera for an invite. Its name is longer than `door`, because the router opens the shortest one first |

### Routes of the TV

| Address | File | What |
|---|---|---|
| `/find` `/pair` `/who` | `find` `pair` `who` | made. The rooms themselves are in `src/tv/door`: looking for movo, two homes, the address, the code, name and password, the invite, who is watching |
| `/` `/title/[id]` `/genre/[id]` `/search` `/library` `/requests` `/request/[id]` `/downloads` `/checks` `/inbox` `/account` `/picture` `/health` `/storage` `/storage-all` | `(in)/…` | made. The pages are in `src/tv`, one file each, and what they are made of is in `src/tv/stage`. What asks something lies over the page (`openSheet`, `question`) and has no address. The player lies over everything: `src/tv/play` |

`src/tv/stage` is the stage of all pages: `Frame` (what lies over the pages), `Side` (the menu at the side, its small sign, and what Back does; its rules are in `places.ts`), `keep.ts` (who has the focus), `Room` (a page, its scrolling and where the focus comes back to), `Spot` (everything one can choose), `Shelf` and `Line` (rows), `lists` (settings-like rows), `Sheet`, `Nothing` (empty pages). Its numbers are those of the drawing: `pt(1)` is one point of its 960 × 540. The rules of requests, downloads, movo's questions, the inbox and the languages are shared with the phone, in the `model.ts`, `room.ts`, `flow.ts` and `reads.ts` under `src/phone`. `Clear` is the glass of an Apple TV. Everything over a film is made of it. The menus, buttons and dots on a picture can be too, but that is switched off for now (`PAGES` in `Clear.tsx`), and they are plain surfaces. It never stands in something that fades as a whole, because the TV leaves it away then: it comes and goes by itself (`seen`), and `ClearHere` has a still surface ready while a page changes. `useGlass()` says whether there is any; an Android TV, an older Apple TV and "Reduce Transparency" have none. `src/tv/links.tsx` says where a link of the phone leads on the TV. What needs typing is left to the phone, and the TV says so

`modules/couch` is a small native module of our own, for the Apple TV only. It tells three things React Native doesn't, or tells too late:

- **Back in a page that was pushed.** tvOS closes such a page before JavaScript hears the key. While the page is scrolled down, `BackView` takes one press and the page goes to its start. The second press, a held one, and everything in a sheet or a menu stay with the TV. Without an answer within half a second the page closes, so nobody gets stuck.
- **An arrow that leads nowhere**, in the moment it goes down (`onNowhere`). React Native tells arrows only when they come up. The top of Home, the large cards and long texts live from it. A swipe says nothing here. On an Android TV `stage/edge.ts` finds it out.
- **The switch for videos that play by themselves** (Settings, Accessibility, Motion). An Android TV has none, so movo has its own on the account page.

After a change in it the app has to be built anew with `CLEAN=1`. `stage/first.ts` holds the rule for Back, with a test.

`src/tv/play`: `couch.ts` decides what every key does and what is chosen, without drawing anything, and `couch.test.ts` holds it to the drawing. Each thing on the film is a file of its own: `Low` (title and bar), `Tools` and `Menu` (subtitles, sound, speed), `Words` (what stands below the bar), `Info`, `Shelf` (chapters, episodes), `Strip`, `Skip`, `Next`, `Rest` (paused for a while), `Wrong`, `Tell` (what is said for a moment). `series.ts` leads from an episode to the page of its series. `where.ts` has every place and size. They were measured on the Apple TV app's own player, and `where.test.ts` holds them to it.

## Running it

```bash
bun install
scripts/movo.sh up            # a made-up movo at localhost:6752: Robin, made-up-for-tests
scripts/metro.sh phone        # hands out the code, port 6750. tv: port 6751
scripts/run.sh iphone         # or ipad, android, appletv, androidtv. Builds when there is no app yet
```

Every change in `src/` is seen at once. A new package needs `BUILD=1 scripts/run.sh …`, and a change in `app.config.ts` needs `CLEAN=1 BUILD=1 scripts/run.sh …`, which also makes the native project anew. `HEAVY="zsh …/slot.sh <who>"` puts builds into a queue. Phone and TV have native projects of their own; `scripts/native.sh` swaps them, because Expo always writes to `ios/` and `android/`.

`scripts/device.sh iphone` (or `appletv`) puts the app on a real device paired with Xcode: a finished build called "movo Dev" with its code inside, so it needs neither Metro nor this Mac afterwards. It doesn't follow changes in `src/`, so run it again for those. It is signed with the team of the certificate on this Mac, or with `DEVELOPMENT_TEAM`, and opens until that certificate runs out, a year at most.

An Apple TV needs Xcode's tvOS runtime (`xcodebuild -downloadPlatform tvOS`), Android needs an emulator called `movo_phone` or `movo_tv`, or a device.

### The Home Screen of an Apple TV

While movo's icon has the focus in the top row, tvOS shows what this person can watch. `plugins/top-shelf` adds that extension to the TV build only. It has no sign-in and asks nobody: movo leaves a list and the pictures in a folder of the app group (`modules/top-shelf`), and the extension reads them. If anything is missing there, tvOS shows movo's own picture from `assets/tv`.

tvOS draws only the picture, so movo puts the film's lettering into its top left corner, or the name when there is none (`modules/top-shelf/ios/Cover.swift`). A soft shade lies behind it when the picture needs one, for at least 3 to 1. After a change in how it is drawn, `DRAWN` in `src/shelf/cover.ts` goes up by one, or the pictures that are there already stay.

- After a change in `plugins/top-shelf` or `modules/top-shelf` the native project has to be made anew: `CLEAN=1 BUILD=1 scripts/run.sh appletv`.
- The list belongs to whoever is watching. It goes when they sign out and while "Who is watching?" is asked. Titles for adults never stand there as new or popular.
- On a real Apple TV both the app and the extension need the capability App Groups, with `group.` and the bundle id of the app. Xcode makes both app ids by itself, but the group has to be registered once at developer.apple.com and ticked in both of them.
- `MOVO_SHELF=0 CLEAN=1` builds the TV app without the extension, for a team that has no such group.

### Android TV

`movo_tv` is a 1080p TV with Android 14 (`system-images;android-34;android-tv;arm64-v8a`, about 8 GB). If it is missing: `avdmanager create avd -n movo_tv -d tv_1080p -k 'system-images;android-34;android-tv;arm64-v8a'`. Then `scripts/metro.sh tv` and `scripts/run.sh androidtv`.

- **The remote:** a short press reaches the app only when the key comes up, a long one at its beginning and its end, and the focus moves already when the key goes down (`src/tv/play/Screen.tsx`).
- **The play keys** belong to the app alone (`ownsPlayKeys` in `app.config.ts`). Otherwise the film's media session hears them too, and one press counts twice.
- **TalkBack:** a bare `Pressable` needs `byReader` (`src/tv/stage/focus.ts`), or OK does nothing. `Spot` and `Press` bring it along. TalkBack keeps the arrows of a slider for itself, so the bar is a button then, and "−10" and "+10" stand above it.
- **For the store:** `app.config.ts` asks for `armeabi-v7a` as well as `arm64-v8a`, because many TVs and sticks are 32-bit. Banner, leanback launcher and "no touch needed" are set there too.

## For the stores

Without `APP_VARIANT=development`, `app.config.ts` describes the app for the App Store and Google Play: `com.unhingged.movo`, called "movo".

- **Name and version** stand in `store/app.json`, and nowhere else. `name` is under the icon, `listing` is the name on the page of the store.
- **The number of a build** is made of the time (`store/number.ts`), so it always rises. Phones and tablets get even numbers, TVs odd ones, because Google counts both as one app. A build takes it once: `MOVO_BUILD=$(bun store/number.ts phone)`, or `tv`.
- **What no store may get** is listed in `store/not-in-a-store.ts`: test pages, ways in for tests, made-up films and people, the development app, and the name of whoever made the build. Something new that is only for building belongs there. A test page begins with `/** Only while building`, and `metro.config.js` keeps it out.
- `bun run test:store` makes the code of all four apps as a store would get it and looks into it. First it makes the development app, where everything on the list has to be found. It takes some minutes and needs neither Xcode nor Android.
- `bun store/look.ts movo.ipa` looks into a finished app, packed or not.
- **Expo's computers make the apps for the stores.** `bun store/send.ts iphone` (or `appletv`, `android`, `androidtv`) shows what would go along and sends nothing. `--send` hands it over, `--submit <build>` gives a finished app to the store. Look into it with `store/look.ts` before. What may go along is in `store/upload.ts`. It needs Node 22.13 or later.
- **A tag on `main` does it all by itself** (`.eas/workflows`): `ios/0.8.0` for iPhone and iPad, `tvos/0.8.0`, `android/0.8.0`, `androidtv/0.8.0`, or `apps/0.8.0` for all four. Expo runs the tests, makes the app and looks into it. The iPhone and the Apple TV app then go on to TestFlight; the ones for Android wait at Expo until it has a key for Google Play. The number has to be the one in `store/app.json`; the same version once more is `ios/0.8.0-2`. Nothing has to be kept secret on GitHub: both projects at Expo are connected to this repository, with the folder `apps/movo`, and the papers of each app are there already (`--papers`).
- Make a build for a store in a folder outside of your home, such as `/private/tmp`. Compilers write down where a file was, and your name is in that.
- An Android app for the store comes out unsigned. `store/new-key.sh` makes the key for it, once.
- What the apps do with data gets a page of its own, `docs/privacy.md`, before anybody outside of the team tests them. Whoever changes what is sent, or adds a package that sends something, changes that page and the answers in both stores.

## Trying it

```bash
bunx tsc --noEmit && bunx tsc --noEmit -p tsconfig.tv.json
bun run test
scripts/flow.sh sign-in                                         # drives the simulator, with the same lock as shot.sh
scripts/flow.sh join -e LINK='movo://join?link=…' -e NAME=Kim -e PASSWORD=also-made-up-1
SEAT=$(scripts/seat.sh localhost:6763 Robin made-up-for-tests)    # somebody at another movo, for one start
scripts/flow.sh play-film -e SEAT=$SEAT -e TITLE=m-127 -e NAME='Salt Road'   # also play-series, play-missing: what they need stands on top
scripts/flow.sh me-people -e MOVO=localhost:6762                # me-library, me-account, me-tv, me-forgot, me-join: a movo with the made-up household. They load it anew each time
DEVICE=android scripts/flow.sh me-people -e MOVO=localhost:6762 # the same on the Android emulator, after: adb reverse tcp:6762 tcp:6762
scripts/shot.sh /title/m-129 out.png dark                       # one screen, one picture
scripts/shot.sh /requests out.png light accessibility-large     # with large text
```

Every test begins with `tests/flows/start.yaml`: it opens the app as SEAT at the screen OPEN. An iPhone gets that as launch arguments. Android can't read those, so there it is a link, `movo://test?open=…&seat=…&rests=…`, which only a development app understands and only when the link starts it (`src/api/lent.ts`). `yes.yaml` answers a question of the system, `look.yaml` opens the search field. The button of a sheet has the id `ok`.

`run-*`, `find-*`, `play-*`, `me-*` run on Android too, with `DEVICE=android` and `adb reverse` for the port of the movo. What a film does is in its log: `adb logcat -d -s ReactNativeJS | grep movo_film | tail -1`.

A Maestro test presses more surely with the keyboard's own key than with a button right after typing: it types without the keyboard on the screen, which then comes up and moves the button.

Look at each screen in light and dark, with the largest text, and with a screen reader's names. Only one simulator at a time.

### Trailers in a simulator

In a simulator a trailer never begins: it stays on "Asking YouTube", or YouTube's own circle turns for ever. Trailers are not broken. The simulator says that it plays AV1 and then can't, and YouTube believes it.

To see one play, work in a copy of this folder. Put the text of `scripts/noav1.js` into the web view of `src/phone/find/tube/Film.tsx`, as `injectedJavaScriptBeforeContentLoaded={…}` together with `injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}`. This never goes into `src`: a real iPhone says what it can really play.

An app that was built without `react-native-webview` opens YouTube outside instead, and so does the TV app.

## Not known yet

- Playing was tried on a simulated iPhone and iPad with movo's own streams. What only a real device shows: whether pulling at the left edge makes the screen brighter, HDR and Dolby as they are, HEVC 10 bit without converting, the small window on an iPhone, the lock screen, calls and headphones, and a weak Wi-Fi.
- On Android, playing was tried on an emulator: as it is, repacked, converted, series, the small window, turning, leaving and coming back. An emulator has no real picture or sound chip, so what a phone plays as it is, and how warm it gets, only a real one shows.
- On Android, somebody who changes the size of the text in the quick settings, with movo open under them, sees it only when they come back to movo the next time. From Android's settings it follows right away. React Native tells the app only then.
- On Android, the small window of a film wider than 2.39:1 has black bars at the top and bottom: expo-video leaves its shape out there. And its own button for "previous" begins the film anew.
- The TV app runs on a real Apple TV. On Android TV it was walked through only on an emulated one. Not known there: real remotes, a slow stick, and what a voice remote sends. Not known on both: HDR and Dolby.
- Android makes a view that shows nothing only once it gets a colour, and then without its round corners. Give a view that goes from no colour to one `collapsable={false}`. And a `flexBasis` in percent keeps what it was after a turn, on every system: use `width`.
- `src/player/screen.ts` says what a device can play. HDR, Dolby sound and 4K on a TV can only be checked on real devices, so it promises less rather than more. AVPlayer refuses an HDR film where the screen has no HDR, so the app says so before it asks. `src/player/light.ts` has what follows then: a newer movo copies the picture and the device makes normal colours of it, an older one converts, and then the app asks for 720p, unless somebody chose a size. Subtitles that are pictures are drawn into the film, so they bring the same 720p along, and without them the copied picture comes back. What a player refuses all the same is asked for in the next simpler way.
- Finding movo by itself looks through the home network. That was tried only on this Mac, not on a real Wi-Fi.

## Licence

The apps in this folder are under the [MIT licence](LICENSE). movo's server and everything else in the project stay under the AGPL 3.0. The typeface in `assets/fonts` keeps its own, the SIL Open Font License.
