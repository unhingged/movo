// The frame: menu for each role, More in a narrow window, sheets with the keyboard, the way back, the door, and what somebody sees
// when a page fails or movo doesn't answer. The menu is compared with the prototype.   npm run frame
import { app, at, calm, proto, soon, stop, webkit } from './_open.mjs';

let good = 0, bad = 0;
const ok = (what, yes, but = '') => { if (yes) good++; else { bad++; console.log(`FAIL ${what}${but === '' ? '' : `: ${typeof but === 'string' ? but : JSON.stringify(but)}`}`); } };
const same = (what, a, b) => ok(what, JSON.stringify(a) === JSON.stringify(b), `${JSON.stringify(a)} in the prototype, ${JSON.stringify(b)} here`);
const part = async (name, run) => { try { await run(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message.split('\n')[0]}`); } };
const path = (p) => { const u = new URL(p.url()); return u.pathname + u.search; }, h1 = (p) => p.locator('h1').first().innerText(), focus = (p) => p.evaluate(() => { const n = document.activeElement; return n.getAttribute('aria-label') || n.closest('.field')?.querySelector('label, span')?.textContent || n.textContent.trim().slice(0, 30); });
const shut = { '/people': (r) => r.fulfill({ status: 404, json: { code: 'missing', message: 'Not here.', field: null } }) };
// Words of the menu that somebody sees. The numbers in it are data
const words = (p, box) => p.evaluate((b) => [...document.querySelectorAll(`${b} .side :is(span, h2)`)].filter((n) => n.offsetWidth && !n.closest('.face')).map((n) => n.textContent.trim()).filter(Boolean), box);
const more = (p, box) => p.evaluate((b) => [...document.querySelectorAll(`${b} > .over .sheet :is(h2, .row b, .row small, footer button)`)].map((n) => n.textContent.trim()), box);

await Promise.all([
  // ---------- The menu ----------
  ...[['owner', 'nora'], ['admin', 'nora'], ['member', 'aron'], ['viewer', 'mate']].flatMap(([role, who]) => [1440, 420].map((width) => part(`menu ${role} ${width}`, async () => {
    const P = await proto(`world=home&screens=web:${who}:discover&still`, { width }); if (role === 'admin') await P.page.evaluate(() => { Movo.stage.world.W.people.find((p) => p.id === 'nora').role = 'admin'; Movo.stage.draw(); }); const W = await app({ role, width, less: true }), n = `menu of the ${role} at ${width}`; await W.page.goto(`${at}/discover`); await W.page.waitForSelector('.side');
    ok(`${n}: the prototype's person`, await P.page.evaluate((r) => Movo.stage.world.W.people.some((p) => p.role === r), role)); same(n, await words(P.page, P.box), await words(W.page, '#movo'));
    ok(`${n}: where one is`, (await W.page.locator('.side [aria-current="page"]').allInnerTexts()).join() === 'Discover');
    if (width === 420 && (role === 'owner' || role === 'admin')) {
      for (const [p, b] of [[P.page, P.box], [W.page, '#movo']]) { await p.locator(`${b} .side .more`).click(); await p.waitForSelector(`${b} > .over .sheet`); }
      same(`${n}: More`, await more(P.page, P.box), await more(W.page, '#movo'));
      await W.page.locator('.sheet').getByText('People').click(); await W.page.waitForURL('**/people'); ok(`${n}: More leads on and closes`, await soon(() => W.page.locator('#movo > .over').count(), (x) => x === 0) === 0);
      ok(`${n}: More is marked then`, await soon(() => W.page.locator('.side .more').getAttribute('aria-current'), (x) => x === 'page') === 'page');
    } else {
      const name = width === 420 ? '.side .more' : '.side .me :is(a, button)', title = []; for (const [p, b] of [[P.page, P.box], [W.page, '#movo']]) { await p.locator(`${b} ${name}`).click(); await p.waitForSelector(`${b} > .over .sheet h2`); title.push(await p.locator(`${b} > .over .sheet h2`).first().innerText()); }
      same(`${n}: the name opens a sheet`, ...title); await W.page.keyboard.press('Escape'); await W.page.waitForSelector('.sheet', { state: 'detached' }); ok(`${n}: over the page one was on`, path(W.page) === '/discover', path(W.page));
    }
    ok(`${n}: no errors`, !W.errors.length, W.errors); await P.close(); await W.close();
  }))),

  // ---------- A link that looks like a button ----------
  // The prototype has buttons where movo has links. Each look as both, in every place it stands: nothing somebody sees may differ
  ...[false, true].map((dark) => part(`links, ${dark ? 'dark' : 'light'}`, async () => {
    const { page: p, close } = await app({ dark, less: true }); await p.goto(`${at}/kit`); await p.waitForSelector('.topbar h1'); /* "auto" on a link is the hand too: Safari's says it like that */ const cdp = webkit ? null : await p.context().newCDPSession(p);
    await p.evaluate(() => {
      const looks = ['b', 'b main', 'b danger', 'b plain', 'b main danger', 'b round', 'b big main', 'b wide main', 'b busy', 'b main busy', 'row', 'card'], places = ['<div class="acts">@</div>', '<div class="rows">@</div>', '<div class="rows"><div class="row"><span class="body"><b>A</b></span><span class="trail">@</span></div></div>', '<div class="note need"><div><b>A</b>@</div></div>', '<div class="empty">@</div>', '<div class="tools">@</div>', '<div class="sheet m"><footer>@</footer></div>', '<div class="alert"><div>@</div></div>', '<ol class="guide"><li><div><p>@</p></div></li></ol>', '<nav class="side">@</nav>', '<nav class="side"><div class="me">@</div></nav>'], inside = '<svg class="i" viewBox="0 0 24 24"></svg><span>Words</span><b>Bold</b>';
      const box = document.createElement('div'); box.id = 'links'; document.querySelector('main .content').prepend(box);
      for (const place of places) for (const look of looks) for (const [tag, more] of [['button', 'type="button"'], ['a', 'href="/x"'], ['a', 'href="https://example.com/" target="_blank"']]) box.insertAdjacentHTML('beforeend', `<div style="position:relative" data-is="${tag}${more.includes('target') ? ' to another site' : ''}">${place.replace('@', `<${tag} ${more} class="${look}" data-look="${look} in ${place.replace(/<[^>]*class="([^"]*)"[^>]*>|<[^>]*>|@|A/g, (_, c) => (c ? `${c} ` : '')).trim()}">${inside}</${tag}>`)}</div>`);
    });
    const read = () => p.evaluate(() => { const see = (e, q) => { const c = getComputedStyle(e, q); return ['color', 'backgroundColor', 'backgroundImage', 'boxShadow', 'borderRadius', 'borderTopWidth', 'opacity', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'padding', 'display', 'gap', 'textDecorationLine', 'textAlign', 'whiteSpace', 'cursor', 'filter', 'scale'].map((k) => `${k} ${k === 'cursor' && c[k] === 'auto' && e.closest('a') ? 'pointer' : c[k]}`); }, size = (e) => { const r = e.getBoundingClientRect(); return `size ${Math.round(r.width)} ${Math.round(r.height)}`; }; return [...document.querySelectorAll('#links [data-look]')].map((e) => [e.dataset.look, e.closest('[data-is]').dataset.is, [size(e), ...see(e), ...see(e, '::before').map((x) => `before ${x}`), ...[...e.children].flatMap((x) => see(x).map((y) => `${x.tagName} ${y}`))]]); });
    for (const state of webkit ? [''] : ['', 'hover', 'active', 'focus-visible']) {
      if (state) { const { root } = await cdp.send('DOM.getDocument'), { nodeIds } = await cdp.send('DOM.querySelectorAll', { nodeId: root.nodeId, selector: '#links [data-look]' }); await cdp.send('CSS.enable'); for (const nodeId of nodeIds) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [state] }); await p.waitForTimeout(400); await calm(p); }
      const all = await read(), off = []; for (let i = 0; i < all.length; i += 3) for (const [look, is, seen] of all.slice(i + 1, i + 3)) { const d = seen.filter((x, k) => x !== all[i][2][k]); if (d.length) off.push(`${look} as ${is}: ${d.slice(0, 3).join(', ')} instead of ${all[i][2].filter((x, k) => x !== seen[k]).slice(0, 3).join(', ')}`); }
      ok(`links look like buttons, ${dark ? 'dark' : 'light'}${state && `, ${state}`} (${off.length} of ${(all.length / 3) * 2} don't)`, all.length > 390 && !off.length, off.slice(0, 2).join(' || '));
    }
    await close();
  })),

  // ---------- Sheets and questions with the keyboard ----------
  part('keyboard', async () => {
    const { page: p, errors, close } = await app({}); await p.goto(`${at}/kit`); const button = (name) => p.getByRole('button', { name, exact: true });
    await button('Sheet').focus(); await p.keyboard.press('Enter'); await p.waitForSelector('.sheet'); ok('a sheet starts in its first field', await p.evaluate(() => document.activeElement.matches('.sheet input')));
    ok('the page behind is out of reach', await p.evaluate(() => document.querySelector('.page').inert)); ok('and the sheet has a name', await p.getByRole('dialog', { name: 'Invite somebody', exact: true }).count() === 1);
    const round = []; for (let i = 0; i < 6; i++) { await p.keyboard.press(i > 3 ? 'Shift+Tab' : 'Tab'); round.push(await p.evaluate(() => !!document.activeElement.closest('.sheet'))); } ok('Tab stays inside', round.every(Boolean), round);
    await p.keyboard.press('Escape'); await p.waitForSelector('#movo > .over', { state: 'detached' }); ok('Escape closes it', true); ok('and the cursor is back on the button', await focus(p) === 'Sheet', await focus(p)); ok('and the page can be used again', !(await p.evaluate(() => document.querySelector('.page').inert)));
    await button('Question').click(); await p.waitForSelector('[role="alertdialog"]'); ok('a question starts on what changes nothing', await focus(p) === 'Cancel', await focus(p)); await p.keyboard.press('Escape'); await p.waitForSelector('#movo > .over', { state: 'detached' }); ok('Escape says no', /Kept/.test(await soon(() => p.innerText('main'), (x) => /Kept/.test(x))));
    await button('Question').click(); await p.waitForSelector('.alert'); await p.locator('#movo > .over .dim').click({ position: { x: 5, y: 5 } }); await p.waitForTimeout(250); ok('a press beside a question does nothing', await p.locator('#movo > .over .alert').count() === 1); await p.locator('.alert').getByText('Remove', { exact: true }).click(); ok('yes is yes', /Removed/.test(await soon(() => p.innerText('main'), (x) => /Removed/.test(x))));
    await button('Sheet').click(); await p.waitForSelector('.sheet'); await p.locator('#movo > .over .dim').click({ position: { x: 5, y: 5 } }); await p.waitForSelector('#movo > .over', { state: 'detached' }); ok('a press beside a sheet closes it', true); ok('nothing is left behind', await soon(() => p.evaluate(() => document.querySelectorAll('.mo-gone, .mo-old').length), (x) => x === 0) === 0); ok('keyboard: no errors', !errors.length, errors); await close();
  }),
  part('pulling a sheet', async () => {
    const { page: p, close } = await app({ width: 420 }); await p.goto(`${at}/kit`); const open = async () => { await p.getByRole('button', { name: 'Small sheet', exact: true }).click(); await p.waitForSelector('#movo > .over .sheet header'); await calm(p); return p.locator('#movo > .over .sheet header').boundingBox(); }, pull = async (by) => { const r = await open(), x = r.x + 30, y = r.y + 12; await p.mouse.move(x, y); await p.mouse.down(); for (let i = 1; i <= 8; i++) { await p.mouse.move(x, y + (by * i) / 8); await p.waitForTimeout(40); } await p.waitForTimeout(80); await p.mouse.up(); await p.waitForTimeout(500); await calm(p); return () => p.locator('#movo > .over .sheet').count(); };
    ok('a small pull lets the sheet spring back', await (await pull(30))() === 1); await p.keyboard.press('Escape'); await p.waitForSelector('#movo > .over', { state: 'detached' }); await calm(p); ok('a long pull puts it away', await soon(await pull(170), (x) => x === 0) === 0); await close();
  }),

  // ---------- The way back ----------
  part('the way back', async () => {
    const { page: p, errors, close } = await app({ height: 420 }); await p.goto(`${at}/kit/discover`); await p.waitForSelector('.card'); await p.evaluate(() => { document.querySelector('main').scrollTop = 160; }); await p.locator('.card').nth(1).scrollIntoViewIfNeeded(); await p.waitForTimeout(150);
    const top = () => p.evaluate(() => document.querySelector('main').scrollTop), before = await top(), near = (x) => Math.abs(x - before) < 3; await p.locator('.card').nth(1).click(); await p.waitForSelector('.kit-title'); ok('a new page starts at the top', before > 0 && await soon(top, (x) => x === 0) === 0, [before, await top()]); ok('Back is there', await p.getByRole('button', { name: 'Back' }).count() === 1);
    await p.getByRole('button', { name: 'Back', exact: true }).click(); await p.waitForSelector('.shelf'); await soon(top, near); ok('Back returns to the same place', path(p) === '/kit/discover' && near(await top()), [path(p), await top(), before]);
    await p.goForward(); await p.waitForSelector('.kit-title'); await p.goBack(); await p.waitForSelector('.kit-title', { state: 'detached' }); await soon(top, near); ok('so does the browser', near(await top()), [await top(), before]);
    await p.goto(`${at}/kit/title/dune`); await p.getByRole('button', { name: 'Back' }).click(); await p.waitForSelector('.kit-title', { state: 'detached' }); ok('opened by its address, Back goes one level up', path(p) === '/kit/discover', path(p)); ok('the way back: no errors', !errors.length, errors); await close();
  }),

  // ---------- When something fails ----------
  part('a page that fails', async () => {
    let up = false; const { page: p, errors, close } = await app({ asks: { ...shut, '/made-up': (r) => (up ? r.fulfill({ json: { text: 'Here it is' } }) : r.fulfill({ status: 422, json: { code: 'disk', message: 'The disk is full.', field: null } })) } });
    await p.goto(`${at}/kit/loads`); await p.waitForSelector('.empty'); ok('it says so in plain words', /This didn't load\s*The disk is full\./.test(await p.innerText('.empty')), await p.innerText('.empty')); ok('and the menu stays', await p.locator('.side').count() === 1); up = true; await p.getByRole('button', { name: 'Try again' }).click(); await p.waitForSelector('text=Here it is'); ok('Try again tries again', true); ok('a page that fails: no errors', !errors.length, errors);
    await p.route('**/slices/people/People.tsx*', (r) => r.fulfill({ contentType: 'text/javascript', body: 'export default () => { throw new Error("On purpose"); }' })); await p.goto(`${at}/people`); await p.waitForSelector('text=This page broke'); ok('a page that breaks keeps the menu', await p.locator('.side').count() === 1); await p.goto(`${at}/nowhere`); await p.waitForSelector('text=There is nothing here'); ok('an old address keeps the menu', await p.locator('.side').count() === 1); await close();
  }),
  part("movo doesn't answer", async () => {
    let up = false; const { page: p, close } = await app({ asks: { ...shut, '/me': (r, me) => (up ? r.fulfill({ json: me }) : r.abort()) } });
    await p.goto(`${at}/people`); await p.waitForSelector(".empty >> text=movo doesn't answer"); ok('there is one way on', (await p.locator('.empty button').allInnerTexts()).join() === 'Try again'); up = true; await p.getByRole('button', { name: 'Try again' }).click(); await p.waitForSelector('.side'); ok('and it goes on where one was', path(p) === '/people', path(p)); await close();
    let asked = 0; const { page: q, close: end } = await app({ asks: { '/me': (r) => ++asked && r.fulfill({ status: 422, json: { code: 'data', message: "movo can't write to its data folder.", field: null } }) } }); await q.goto(`${at}/`); await q.waitForSelector('.bare h1, .bare h2'); await q.waitForTimeout(1200); ok('and movo isn\'t asked again and again', asked < 4 && await q.locator('.bare :is(h1, h2)').count() > 0, asked); const text = await q.innerText('.bare'); ok("a data folder movo can't write to has its own page", !text.includes("doesn't answer"), text.slice(0, 80)); await end();
  }),

  // ---------- The door ----------
  part('the door', async () => {
    const again = (p) => p.evaluate(async () => { const { queries } = await import('/src/api/client.ts'); await queries.invalidateQueries({ queryKey: ['me'] }); });
    const A = await app({ role: null, done: false }); await A.page.goto(`${at}/people`); await A.page.waitForURL('**/setup'); ok('setup comes first', true); await A.page.waitForSelector('.bare h1, .bare h2'); A.me.setupDone = true; A.me.person = { id: 'nora', name: 'Nóra', email: null, role: 'owner', skipsApproval: true, limit: null, via: 'movo', seenAt: null }; await again(A.page); await A.page.waitForSelector('.side'); ok('finishing it leads into movo', !path(A.page).startsWith('/setup'), path(A.page));
    for (const role of [null, 'owner']) { const B = await app({ role, asks: { '/setup': (r) => r.fulfill({ json: { hasOwner: true, done: true, at: null, steps: [] } }) } }); await B.page.goto(`${at}/setup`); await B.page.waitForSelector('.bare h1, .bare h2'); await soon(() => B.page.innerText('.bare'), (x) => /already set up/.test(x)); ok(`setup is over, ${role ? 'signed in' : 'nobody signed in'}`, path(B.page) === '/setup' && /already set up/.test(await B.page.innerText('.bare')), [path(B.page), (await B.page.innerText('.bare')).slice(0, 80)]); await B.close(); }
    const C = await app({ role: null }); await C.page.goto(`${at}/people`); await C.page.waitForURL(/signin/); ok('nobody signed in: sign in, then on to that page', path(C.page) === '/signin?to=%2Fpeople', path(C.page)); await C.close();
    const D = await app({ role: 'member', asks: shut }); await D.page.goto(`${at}/people`); await D.page.waitForSelector('text=This page is for people who run movo'); ok('a member is told who a page is for', true); await D.page.goto(`${at}/signin?to=//evil.example/x`); await D.page.waitForSelector('.side'); ok('signing in never leads to another site', new URL(D.page.url()).origin === at, D.page.url()); await A.close(); await D.close();
  }),
]);
await stop(); console.log(`${good} ok, ${bad} failed`); process.exit(bad ? 1 : 0);
