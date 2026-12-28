# The clickable prototype

`../try.html` puts one or two screens on one world. Nothing is sent anywhere.

- `core.js`: the world, what people and movo do to it, the quality rules, the screen class (`c`) and small pieces.
- `kit.css`: the look. Tokens and components, after Apple's Human Interface Guidelines.
- `data.js`, `icons.js`, `posters/` (posters stay out of git).
- `flow.js`: what several parts share: folders and disks, tags, email, codes for a new password, joining, and the numbered guide.
- `motion.js`: how things move. A screen is redrawn by patching the page, so it notes where things were before and animates after.
- `title.js`: the page of a movie or a series, for web and phone. `episodes.js` has the episodes (TVmaze, CC BY-SA), `stills/` their pictures (out of git).
- `request.js`: everything a request can do. `request-page.js` draws its page (`rb-`). `dropped/` has the two designs that were not chosen.
- `search.js`: finding a title in spite of typing mistakes, for web and phone, and the page Search (`se-`).
- `sure.js`: "movo asks", the questions about files and downloads movo isn't sure about (`as-`).
- `sites.js`, `sites-more.js`: the made-up list of sites, and what each of them asks for.
- `phone-home.js`, `phone-states.js`, `phone-cases.js`, `phone-more.css`: the rest of the phone app. `subtitles.js` (`sb-`) is a proposal that isn't built.
- One part per file, each with its own CSS file and class prefix: `setup` (`su-`), `connect` (`co-`), `admin` (`ad-`), `member` (`me-`), `phone` (`ph-`), `files` (`fi-`, folders, tags, checks), `notify` (`no-`, email and notifications), `door` (`do-`, getting in on the phone), `sites` (`si-`, every kind of indexer).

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
