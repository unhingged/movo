# The clickable prototype

`../try.html` puts one or two screens on one world. Nothing is sent anywhere.

- `core.js`: the world, what people and movo do to it, the quality rules, the screen class (`c`) and small pieces.
- `kit.css`: the look. Tokens and components, after Apple's Human Interface Guidelines.
- `data.js`, `icons.js`, `posters/` (posters stay out of git).
- `brand.js`: the written name (`MovoBrand`), the head (`MovoHead`) and the icon (`MovoIcon`). `node apps/movo/scripts/icon/make.mjs` writes it, which comes here together with movo's apps.
- `flow.js`: what several parts share: folders and disks, tags, email, codes for a new password, joining, and the numbered guide.
- `motion.js`: how things move. A screen is redrawn by patching the page, so it notes where things were before and animates after.
- `faces.js`: the twelve pictures somebody can have instead of their letter, drawn here from plain shapes. The apps and the browser take them from this file, with the same ids. `picture.js`, `picture.css` (`av-`): choosing one, the step after an invite, and how one closes over another. It is `p.picture` in the world: an id, or `null` for the letter. `M.face(p)` draws either, and an id without a drawing is the letter too. In the made-up home nobody has chosen yet. `M.picture.later(W)` gives Nóra the owl and Áron the popcorn, and the boards use it.
- `title.js`: the page of a movie or a series, for web and phone, with its trailer and scores, and Settings, Scores. Scores and facts in `data.js` (`MovoFacts`) are made up, and so are the wide pictures of Dune, Interstellar and The Grand Budapest Hotel.
- `episodes.js` has the episodes (TVmaze, CC BY-SA), `stills/` their pictures (out of git).
- `request.js`: everything a request can do. `request-page.js` draws its page (`rb-`). `dropped/` has the designs that were not chosen.
- `empty.js`: pages with nothing on them. `M.empty(icon, title, text, act, look)`, where the look is `room`, `grey`, `film`, `strip` or none. `empty-cases.js` has their use cases.
- `search.js`: finding a title in spite of typing mistakes, for web and phone, and the page Search (`se-`).
- `sure.js`: "movo asks", the questions about files and downloads movo isn't sure about (`as-`).
- `sites.js`, `sites-more.js`: the made-up list of sites, and what each of them asks for.
- `phone-home.js`, `phone-states.js`, `phone-cases.js`, `phone-more.css`: the rest of the phone app. `phone-storage.js`, `phone-storage.css` (`ps.`, `ps-`): the disks with what is on them, all titles by size, and Make room on a phone, a tablet and a TV. `subtitles.js` (`sb-`) has everything about subtitles, and stays silent in a world without `W.subs`.
- `play.js`, `play.css` (`wp-`, `wa-`): watching, and the player. `play-phone.js`, `play-phone.css`: the same player held in a hand (`class Hand`), the row "Carry on watching", bars and ticks on covers, what isn't here yet in the library and the search, letting a TV in, and their use cases (`ph-carry` and so on).
- `pad.js`, `pad.css` (`pd-`): the app on an iPad. It is a screen of kind `web` with `pad: true`: the web app's pages and side list with room for fingers, the phone's order on Home, its sheets and its player. `stands: true` in a use case stands it up.
- `curve.js`: Apple's corner in the frames of an iPhone, an iPad and an Apple TV, as the app draws it. Write `border-radius` as always. The browser app and Android stay round, and so does a browser without `corner-shape` (Safari and Firefox today).
- `corners.css`: how round things are on an iPhone and an iPad (cover 12, wide picture 14, card, group and field 26, sign .26 of its side), as `CORNER` in the app's `src/look/size.ts`. A new card or cover goes in there too. Android, the browser app and the TVs keep the numbers of their own stylesheets.
- `device.js`, `device.css` (`dv-`): any device on any board, a TV, an iPhone, an Android phone, an iPad or a browser, large to use or small as a picture. How to call it is at the top of the file.
- `../signin.html` shows every way to sign in on every device: `?on=tv`, `iphone`, `android`, `ipad` or `web`, and `&open=two-homes` for one of its pictures. The moments are in `signin.js` and `../tv/scenes.js`. The iPad uses the steps of `door.js` in the arrangement of the browser's sign-in (`page()` there, and the end of `pad.css`).
- `play-maybe.js`, `play-maybe.css` (`mb-`): what isn't decided yet, playing on the TV with the phone as the remote, and films taken along. It only shows in a world with `W.maybe`.
- `../phone.html` shows all of it for iPhone, Android and iPad, and is the one design for the apps. `../phone.html?on=ipad&who=member` opens it that way. `../player/hand.html` and `../player/tv.html` are an older second design, kept to compare. Nothing links to them.
- One part per file, each with its own CSS file and class prefix: `setup` (`su-`), `connect` (`co-`), `admin` (`ad-`), `member` (`me-`), `phone` (`ph-`), `files` (`fi-`, folders, tags, checks), `notify` (`no-`, email and notifications), `door` (`do-`, getting in on the phone and the iPad), `sites` (`si-`, every kind of indexer).

An outside service always gets `Movo.guide(steps)`: numbered steps with the real link, what to copy, and a field to paste each value into.

## A part

```js
Movo.view('web', 'people', { title: 'People', nav: true, icon: 'people', group: 'Manage', order: 60, roles: ['owner', 'admin'], badge: (c) => 0, tools: (c) => '', render: (c) => '…' });
Movo.sheet('invite', { title: 'Invite', size: 'm', main: (c, p) => ({ label: 'Create link', do: 'invite.make', off: false }), render: (c, p) => '…' });
Movo.act('invite.make', (c, a, b) => { … });               // data-do="invite.make:a:b"
Movo.case({ id, group, title, say, world: 'home', screens: [{ kind: 'web', as: 'nora', at: 'people' }], before: (W) => {} });
```

`c.W` the world, `c.me` who is signed in, `c.admin`, `c.f` what is typed on this screen, `c.v.p` the view's parameters.
`c.go(view, params)`, `c.root(view)`, `c.back()`, `c.open(sheet, params)`, `c.close()`, `c.toast(text, undo)`, `c.ask({ title, text, ok, danger, do })`.
An action changes the world or the screen; everything redraws after it. Never keep state in the DOM. Give list items a `data-k`.

For motion: `light: (c) => id` on a view says which poster lights it, `data-land` marks where a poster flies to (`data-land="full"` for a large cropped one), `data-show="key"` keeps the chosen item of a sideways list in view, `o.k` names a row or group that should move instead of being redrawn, `o.busy` shows a button at work. An action gets the pressed element as its last argument, so check optional arguments with `typeof x === 'string'`.
