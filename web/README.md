# movo's web app

React, Vite and TypeScript. The look comes from `prototype/demo/` and keeps its class names.

```sh
npm run dev      # PORT (5173) and MOVO, the server to talk to (http://localhost:6686)
npm run check    # types
npm run types    # makes src/api/types.ts again after a change to a C# contract
npm run build    # into server/Movo.Server/wwwroot
npm run frame    # the menu for each role, sheets, the keyboard, the way back, the door, and what fails
npm run motion   # every movement, played in the prototype and here, with its times
npm run update   # a finished build is replaced while a page is open
```

`/kit` in the dev server shows every shared piece, `/kit/motion` how they move. They need no server. `frame` and `motion` need none either, only Playwright: `web/node_modules/playwright-core`, or its folder in `MOVO_PLAYWRIGHT`.

**The menu, the name at the bottom, the kit and the poster light are 1:1 with the prototype since 2026-12-27 19:30, and all movement since 20:00.** Measured element by element at 1440, 900 and 420, light and dark. A difference you still see there is a fault in the base: report it, don't work around it.

## A slice

One folder in `src/slices/`, found by itself. `index.tsx` holds no pages, because it loads with the app:

```tsx
import type { Slice } from '../../slice';
import { RUNS } from '../../api/me';
import { useWaiting } from './api';

export default {
  routes: [
    { path: '/people', element: () => import('./People'), roles: RUNS },
    { path: '/people/:id', element: () => import('./Person'), roles: RUNS, parent: '/people' },
    { path: '/join/:code', element: () => import('./Join'), bare: true },
  ],
  nav: [{ path: '/people', label: 'People', icon: 'people', order: 60, group: 'Manage', roles: RUNS, badge: useWaiting }],
} satisfies Slice;
```

- A page is the default export of its file. `bare` pages get the whole window and are open to people who aren't signed in.
- `parent` is the path of a sidebar entry. It marks that entry and gives the page a back button.
- `setup`: steps of the setup guide. The body is a default export with `{ onDone, onSkip }`. `setupSteps()` in `src/slices.ts` gives all of them, in order, each with a `Body` to draw in a `<Suspense>`.
- `settings`: rows of the settings page. `settingsRows(role)` gives all of them, in order.
- `slots`: what you draw in a page of another part, as in `slots: { 'title-action': TitleAction }`. That page has `<Slot name="title-action" titleId={id} />`. Wrap a large one in `lazy()`.
- `needs`: your lines for "Needs you" on the overview, as a hook that gives `Need[]` (`slice.ts`). It is called for everybody, so ask the server only when `runs(person)`. `useNeeds()` in `src/slices.ts` gives the lines of all parts, in order. `quiet` ones don't count in the menu's number.
- The slot `account` with `{ onClose }` is the Account sheet that the name in the menu opens. People gives it. Until then the name leads to `/account`.
- `badge`, `useDone`, `sub` and `needs` are hooks, so they may use `useQuery`.
- Your styles: one css file in your folder, imported by the page. Prototype css can come over as it is: everything is inside `.mv`. Press targets that are links now need `:is(a, button)`.

`App.tsx` sends people to `/setup` until `setupDone`, then to `/signin` until somebody is signed in, and back to where they were going. After signing in or finishing setup, only invalidate `['me']`.

After an update the parts of a page that is still open are gone. `src/renew.ts` then loads the page again, once, where the person was going, and waits while a sheet is open or something typed isn't saved. A part has nothing to do for this, as long as it is loaded with `import()`.

## Talking to the server

```tsx
const people = useQuery({ queryKey: ['people'], queryFn: () => api<PersonView[]>('GET', '/people') });
const save = useMutation({ mutationFn: () => api('PUT', `/people/${id}`, { name }), onSuccess: onClose });

<Page title="People"><Load of={people}>{(all) => …}</Load></Page>
<Field label="Name" value={name} onChange={setName} error={problem(save.error, 'name')} />
{problem(save.error) && <Note tone="fail" title={problem(save.error)} />}
```

- The first word of a query key is the live topic. The server says `changed`, and those queries are asked again. So don't poll, and don't invalidate after a change of your own unless the page must show it before the server says so.
- `ApiProblem` has `code`, `message` and `field`. `problem(error, 'name')` is the message for that field, `problem(error)` the one for no field. Always show both.
- `useMe()`, `usePerson()` (somebody is signed in), `runs(person)` (owner or admin).
- movo runs on plain http at home. There is no `navigator.clipboard`, `crypto.randomUUID` or service worker there. Use `Copy`.
- No inline scripts and no files from other addresses: the server's rules refuse them. Pictures come from `/api/art`.

## The pieces, from `src/kit`

| Piece | Props |
|---|---|
| `Page` | `title tools art wide light back`. `art`: the page draws its own `h1`. `light`: the title whose poster lights the room, `id` (0.8) or `[id, 0.4]`. As in the prototype: a title `[id, 1]`, a request `id`, Discover `[the large one, 0.95]`, Library `[the newest, 0.42]`, Overview, Requests, My requests and Downloads `[the newest request on its way, 0.42]`, other pages none |
| `Load` | `of` a query, children get the data. Has the loading and the error state |
| `Group`, `Row` | `head foot k` · `title sub icon tone img trail to onClick chevron label k`. `k`: see Movement |
| `Button` | `main danger plain round big wide busy disabled icon label to href submit onClick tick` |
| `Field` | `label value onChange hint help error options type mode auto end disabled autoFocus`. `onChange` gives the text |
| `Toggle`, `Seg` | `on onChange label disabled` · `label items value onChange`, items are `[value, text]` |
| `Sheet` | `title onClose size main cancel`. `{open && <Sheet …/>}`. Its content is a form: Enter presses `main` |
| `useAsk()` | `await ask({ title, text, ok, danger })` gives true or false. Only for what can't be taken back |
| `toast()` | `toast(text, undo?, sign?)`, the small message at the bottom. Only for what the page doesn't show, mostly with Undo. Never for an error. No full stop at the end. `undo` gives back its promise, so movo can say when that fails |
| `here()` | `here(text, 'ready' \| 'need' \| 'fail')`, a few words beside the button that was pressed, until the next press. For the answer to a check, and for an error without a field or a note. In a mutation: `...atButton`, or `onMutate: pressed` and its answer as the last argument |
| `Copy` | `text children label main`. The button says "Copied" itself. `useCopy()` for a button that isn't one of the kit |
| `Guide` | `steps`: `{ title, text, link: [text, href], copy: [[label, value]], children, done, off }` |
| `CopyLine` | `label value` |
| `Note`, `Empty` | `tone title children actions` · `icon title children action` |
| `Poster` | `id title size quiet land`, size `s` or `m`. `quiet` when the title stands next to it |
| `Frames`, `Status`, `say()` | `of` a request, `big` with words |
| `Tag`, `Icon`, `Face`, `Code` | `tone icon` · `name label` · `of` a person: `id`, `name` and `picture`. It shows the picture they chose, or their letter, and changes by itself. The drawings are in `regulars.ts` |
| `Go` | A link in movo. A poster in it flies to its place on the next page |
| `Slot` | `name`, and whatever that slot needs |
| `useLight(id, much)`, `useTitle(text)`, `Waiting` | For bare pages |
| `gb(bytes)`, `many(n, 'season')`, `list(names)`, `ago(date)`, `copyText(text)` | |

## Movement

`src/kit/move.ts` is the prototype's `motion.js`. It looks at what is drawn before and after a change and plays the way between, so there is nothing to call. Don't use another animation library. A page only names things:

- `data-k="…"` on everything in a list of your own that can come, go or change its place: a card, a tile, a tag. Use the prototype's names. Unique on a page, and the same thing keeps its name in another list: that is how a request travels from "Waiting" to "On its way". `Row` takes its `to` and `Group` its `head` when you give no `k`. A row without `to` that can move needs one.
- `<Poster land>`, or `data-land` around it, is where a pressed poster flies to, and home again on the way back. Draw it as soon as the id is known. When its place comes later than half a second, nothing flies.
- `<Button tick>` for what sends its row elsewhere, such as Approve: a tick rides along.
- `data-roll` around a number that isn't a percentage and should turn over when it changes.
- `data-shelf` on a row that scrolls sideways: on the way back it stands where it was left, and so does the page.
- Lists called `.me-shelf`, `.shelf` or `.me-ways` come in one after another, the first time only.

## Rules

- **Colour is only ever a state**: green ready, blue on its way, amber needs somebody, red failed or deletes. Always with an icon and words. There is no accent colour. Posters bring the rest.
- **One main button per view.** It says what happens: "Save changes", not "OK".
- **A sheet is for one short task**, one at a time. Anything longer is a page.
- **Words**: plain, short, sentence case, no em dashes. An error says what happened and what to do next.
- **Motion**: 100 to 250 ms, `transform` and `opacity` only, `--mo-glide` to arrive and `--mo-leave` to go. Your own animations go behind `:root[data-motion="on"]`, so "Reduce motion" turns them off.
- **Keyboard and screen reader**: everything that can be pressed is a button or a link. An icon alone needs a `label`. Raw `<button>`s need `type="button"`. A row that can be pressed holds no other control.
- **Widths**: 1440, 900 and 420. Use `@container (max-width: 720px)`, as the kit does, not `@media`. Nothing scrolls sideways.

Never put a query that needs somebody signed in under the `me` key: a 401 there makes the app ask who is signed in, again and again. A slot that fails stays empty and the page goes on, so look at the console when something is missing.
