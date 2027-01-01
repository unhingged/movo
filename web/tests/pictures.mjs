// The pictures of people, with answers of its own: choosing in the account, taken ones, somebody who was faster, the keyboard, what a screen reader hears, less movement,
// a slow line, long names, an older movo, and every place a face stands.   node tests/pictures.mjs [folder for screenshots]
import { app, at, stop, webkit } from './_open.mjs';

const shots = process.argv[2]; let good = 0, bad = 0;
const ok = (what, yes, saw = '') => { if (yes) good++; else { bad++; console.log(`FAIL ${what}${saw === '' ? '' : `: ${JSON.stringify(saw)}`}`); } }, is = (what, saw, want) => ok(what, JSON.stringify(saw) === JSON.stringify(want), saw);
const part = async (name, run) => { try { await run(); } catch (e) { bad++; console.log(`FAIL ${name}: ${e.message.split('\n').slice(0, 3).join(' ')}`); } }, wait = (ms) => new Promise((r) => setTimeout(r, ms));
const someone = (id, name, picture, role = 'member') => ({ id, name, picture, email: null, role, skipsApproval: false, limit: null, via: 'movo', seenAt: '2026-12-31T10:00:00Z' });

/** movo with four people. Nora has the owl, or what `mine` says. old: a movo that knows no pictures. fast: somebody takes this picture before the next press arrives. */
async function home({ old, mine = 'owl', others = [someone('aron', 'Ben', 'popcorn'), someone('dani', 'Dani', 'ticket', 'viewer'), someone('lili', 'Lili', null, 'admin')], delay = 0, fast, asks = {}, name = 'Nora', ...o } = {}) {
  const has = { people: others, puts: [], fast, delay }, person = () => W.me.person, W = await app({ ...o, asks: {
    '/account': (r) => r.fulfill({ json: { person: person(), hasPassword: true, canLeave: true, devices: [{ id: 'd1', name: 'This browser', seenAt: new Date().toISOString(), here: true }] } }),
    '/account/pictures': (r) => (old ? r.fulfill({ status: 404, json: { code: 'missing', message: 'Not here.', field: null } }) : r.fulfill({ json: { taken: has.people.filter((p) => p.picture).map(({ id, name, picture }) => ({ picture, person: { id, name } })) } })),
    '/account/picture': async (r) => {
      const { picture } = r.request().postDataJSON(); has.puts.push(picture); await wait(has.delay);
      if (has.fast === picture) { has.fast = undefined; has.people = has.people.map((p) => (p.id === 'lili' ? { ...p, picture } : p)); }
      const by = picture && has.people.find((p) => p.picture === picture); if (by) return r.fulfill({ status: 409, json: { code: 'picture-taken', message: `${by.name} has this picture already. Choose another one.`, field: 'picture' } });
      person().picture = picture; return r.fulfill({ status: 200 });
    },
    '/people': (r) => r.fulfill({ json: [person(), ...has.people] }), '/people/left': (r) => r.fulfill({ json: {} }), '/invites': (r) => r.fulfill({ json: [] }), ...asks,
  } });
  W.me.person = { ...W.me.person, name, ...(old ? {} : { picture: mine }) }; return { ...W, has, p: W.page };
}
/** The account with everything in it: its heading stands there before movo has answered. how: what leads on to the pictures. */
const open = async (p, how = '.av-edit') => { await p.locator(p.viewportSize().width > 720 ? '.side .me button' : '.side .more').click(); if (p.viewportSize().width <= 720) await p.locator('.sheet .row').last().click(); await p.locator('.sheet h2', { hasText: 'Account' }).waitFor(); await p.locator('.sheet .row', { hasText: 'Change password' }).waitFor(); if (how) { await p.locator(`.sheet ${how}`).click(); await p.locator('.sheet h2', { hasText: 'Picture' }).waitFor(); } };
const pic = (p, where) => p.locator(where).first().evaluate((n) => n.dataset.pic ?? `letter ${n.textContent[0]}`), on = (p) => p.locator('.av-all [aria-checked="true"]').evaluateAll((l) => l.map((n) => n.dataset.k)), focus = (p) => p.evaluate(() => document.activeElement?.dataset.k ?? document.activeElement?.textContent.trim());
const look = async (p, name) => { if (shots) { await p.waitForTimeout(500); await p.screenshot({ path: `${shots}/${name}${webkit ? '-webkit' : ''}.png` }); } };

await Promise.all([
  ...[[1440, false], [1440, true], [390, false], [390, true]].map(([width, dark]) => part(`choosing at ${width}`, async () => {
    const { p, errors, has, close } = await home({ width, height: width === 390 ? 844 : 900, dark }), n = `${width}${dark ? '-dark' : ''}`; await p.goto(`${at}/people`); await p.waitForSelector('.row .face.pic'); await look(p, `people-${n}`);
    await open(p, null); is(`${n}: the account says which`, await p.locator('.sheet [data-k="av-row"] small').innerText(), 'Owl'); ok(`${n}: the name is still there`, (await p.innerText('.av-me')).replace(/\s+/g, ' ').trim() === 'Nora Runs this server', await p.innerText('.av-me')); await look(p, `account-${n}`);
    await p.locator('.sheet [data-k="av-row"]').click(); await p.waitForSelector('.av-grid'); await p.waitForSelector('.av-one.gone'); await look(p, `picture-${n}`);
    is(`${n}: taken ones say whose they are`, await p.locator('.av-one.gone').evaluateAll((l) => l.map((b) => `${b.dataset.k} ${b.innerText.trim()}`)), ['av-popcorn Ben', 'av-ticket Dani']);
    ok(`${n}: nothing scrolls sideways`, await p.evaluate(() => { const s = document.querySelector('.sheet .in'); return s.scrollWidth <= s.clientWidth && document.documentElement.scrollWidth <= innerWidth; }));
    // The movement: one that closes over the new one, about 260 ms, and then it is gone
    // Written down by the page itself in the moment it happens: a busy computer can stand still for longer than the 300 ms it is there
    await p.evaluate(() => { new MutationObserver((_, o) => {
      const w = document.querySelector('.av-now .face-was'); if (!w) return; o.disconnect();
      window.movoClosed = { over: document.querySelector('.av-now .face').dataset.pic, ms: w.getAnimations().map((a) => a.effect.getTiming().duration), name: w.getAnimations()[0]?.animationName };
    }).observe(document, { subtree: true, childList: true }); });
    await p.locator('[data-k="av-mug"]').click(); const mid = await p.waitForFunction(() => window.movoClosed).then((h) => h.jsonValue()); is(`${n}: the old one closes over the new one`, mid, { over: 'mug', ms: [260], name: 'face-close' });
    await p.waitForFunction(() => !document.querySelector('.face-was')); is(`${n}: the server has it`, [has.puts, await on(p), await p.innerText('.av-now b')], [['mug'], ['av-mug'], 'Mug']); if (width > 720) is(`${n}: the menu follows`, await pic(p, '.side .me .face'), 'mug');
    // A taken one can't be chosen and says who has it. In a narrow window that toast lies over the middle of the last row, and a press there is for the row. The page notes by itself who would get it, once the toast is over it
    if (width <= 720) await p.evaluate(() => { const watch = () => {
      const t = document.querySelector('.toast')?.getBoundingClientRect(), r = document.querySelector('.av-letter').getBoundingClientRect(), x = r.left + r.width / 2, y = r.top + r.height / 2;
      if (t && t.left < x && x < t.right && t.top < y && y < t.bottom) window.movoUnder = document.elementFromPoint(x, y).closest('.toast, [data-k]').dataset.k ?? 'the toast'; else requestAnimationFrame(watch);
    }; watch(); });
    await p.locator('[data-k="av-popcorn"]').click({ force: true }); await p.waitForSelector('.toast'); is(`${n}: a taken one`, [await p.innerText('.toast'), await on(p), has.puts.length], ['Ben has this one', ['av-mug'], 1]); await look(p, `taken-${n}`);
    if (width <= 720) is(`${n}: the toast leaves the press to the row under it`, await p.waitForFunction(() => window.movoUnder).then((h) => h.jsonValue()), 'av-letter');
    await p.locator('[data-k="av-letter"]').click(); await p.waitForFunction(() => !document.querySelector('.av-now .face').dataset.pic); is(`${n}: the letter`, [await p.innerText('.av-now b'), await on(p)], ['The letter N', ['av-letter']]); await look(p, `letter-${n}`); is(`${n}: the server has the letter`, has.puts, ['mug', null]);
    await p.locator('.sheet footer button').click(); await p.waitForSelector('.av-me'); is(`${n}: Done leads back to the account`, await p.locator('.sheet [data-k="av-row"] small').innerText(), 'The letter N'); ok(`${n}: no errors`, !errors.length, errors); await close();
  })),

  part('somebody was faster', async () => {
    const { p, has, errors, close } = await home({ fast: 'dog', delay: 1500 }); await p.goto(`${at}/people`); await open(p); await p.locator('[data-k="av-dog"]').click(); await p.waitForSelector('.av-now .face[data-pic="dog"]', { timeout: 700 }).catch(() => {}); is('a press counts at once', await pic(p, '.av-now .face'), 'dog');
    await p.waitForSelector('.sheet .note.fail'); is("it says so in the server's words", (await p.innerText('.sheet .note.fail')).trim(), 'Lili has this picture already. Choose another one.'); ok('and reads it out', await p.locator('.sheet .note.fail').getAttribute('role') === 'alert');
    await p.waitForSelector('[data-k="av-dog"].gone'); is('the grid shows the new state', [await p.locator('[data-k="av-dog"]').getAttribute('aria-label'), await on(p), await pic(p, '.av-now .face')], ['Dog. Lili has this one', ['av-owl'], 'owl']); await look(p, 'faster');
    await p.locator('[data-k="av-moon"]').click(); await p.waitForSelector('.sheet .note.fail', { state: 'detached' }); await p.waitForFunction(() => document.querySelector('.side .me .face').dataset.pic === 'moon'); is('the next one is fine', has.puts, ['dog', 'moon']); ok('faster: no errors', !errors.length, errors); await close();
  }),

  part('the keyboard', async () => {
    const { p, has, errors, close } = await home(); await p.goto(`${at}/people`); await p.locator('.side .me button').focus(); await p.keyboard.press('Enter'); await p.waitForSelector('.av-me'); await p.keyboard.press('Tab'); is('first the picture', await focus(p), 'av-edit'); await p.keyboard.press('Tab'); is('then the row', await focus(p), 'av-row');
    await p.keyboard.press('Enter'); await p.waitForSelector('.av-grid'); await p.waitForSelector('.av-one.gone'); await p.keyboard.press('Tab'); is('Tab goes to what is chosen', await focus(p), 'av-owl'); await look(p, 'focus');
    await p.keyboard.press('ArrowRight'); is('an arrow moves', await focus(p), 'av-ghost'); is('and chooses nothing', [await on(p), has.puts], [['av-owl'], []]);
    await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowRight'); is('taken ones can be reached', await focus(p), 'av-popcorn'); await p.keyboard.press('Enter'); await p.waitForSelector('.toast'); is('but not chosen', has.puts, []);
    await p.keyboard.press('Tab'); is('one Tab leaves the group', await focus(p), 'Done'); await p.keyboard.press('Shift+Tab'); is('and comes back to what is chosen', await focus(p), 'av-owl');
    await p.keyboard.press('ArrowLeft'); await p.keyboard.press('ArrowLeft'); is('round the end', await focus(p), 'av-letter'); await p.keyboard.press('ArrowDown'); is('and round again', await focus(p), 'av-cat'); await p.keyboard.press('Space'); await p.waitForFunction(() => document.querySelector('.side .me .face').dataset.pic === 'cat'); is('Space chooses', [has.puts, await focus(p)], [['cat'], 'av-cat']);
    await p.keyboard.press('Escape'); await p.waitForSelector('.av-me'); await p.waitForFunction(() => document.activeElement?.dataset.k === 'av-row', null, { timeout: 3000 }).catch(() => {}); is('Escape leads back to where one was', await focus(p), 'av-row'); await p.keyboard.press('Escape'); await p.waitForSelector('#movo > .over', { state: 'detached' }); is('and then to the page', await focus(p), await p.locator('.side .me button').textContent()); ok('keyboard: no errors', !errors.length, errors); await close();
  }),

  part('a screen reader', async () => {
    const { p, close } = await home(); await p.goto(`${at}/people`); await p.waitForSelector('.row .face.pic'); const heard = await p.locator('.side .me').ariaSnapshot(); ok('the name once, the picture not', /button "Nora"/.test(heard) && !/owl|img/i.test(heard), heard);
    await open(p, null); ok('the large one says what it does', await p.getByRole('button', { name: 'Change your picture. Now: Owl', exact: true }).count() === 1); await p.locator('.av-edit').click(); await p.waitForSelector('.av-one.gone');
    const grid = await p.getByRole('radiogroup', { name: 'Picture' }).ariaSnapshot(); is('each one by its name', [...grid.matchAll(/radio "([^"]+)"( \[[^\]]+\])*/g)].map((m) => m[1] + (m[0].includes('[checked]') ? ', chosen' : '') + (m[0].includes('[disabled]') ? ', not now' : '')), ['Cat', 'Owl, chosen', 'Ghost', 'Dog', 'Popcorn. Ben has this one, not now', 'Moon', 'Ticket. Dani has this one, not now', 'Behind the curtain', 'Sofa', 'Mug', 'Film reel', 'Ice lolly', 'Only the letter N, on a colour of your own']);
    ok('a new one is said', await p.locator('.av-now b').getAttribute('aria-live') === 'polite'); await close();
  }),

  part('less movement', async () => {
    const { p, close } = await home({ less: true }); await p.goto(`${at}/people`); await open(p); await p.evaluate(() => { window.was = 0; new MutationObserver((l) => { window.was += l.flatMap((r) => [...r.addedNodes]).filter((n) => n.matches?.('.face-was')).length; }).observe(document.body, { subtree: true, childList: true }); });
    await p.locator('[data-k="av-sofa"]').click(); await p.waitForFunction(() => document.querySelector('.side .me .face').dataset.pic === 'sofa'); is('the new one is there at once', await p.evaluate(() => [window.was, document.querySelector('.av-now').getAnimations({ subtree: true }).length, getComputedStyle(document.querySelector('.av-tick')).transitionProperty]), [0, 0, 'none']); await close();
  }),

  part('a slow line', async () => {
    const { p, has, close } = await home({ delay: 700 }); await p.goto(`${at}/people`); await open(p); await p.locator('[data-k="av-dog"]').click(); await wait(150); await p.locator('[data-k="av-reel"]').click(); await p.waitForSelector('[data-k="av-reel"][aria-checked="true"]'); is('the last press shows', [await on(p), await pic(p, '.av-now .face')], [['av-reel'], 'reel']); await wait(900); is('and stays while the first answer comes', [await on(p), await pic(p, '.av-now .face')], [['av-reel'], 'reel']);
    await p.waitForFunction(() => document.querySelector('.side .me .face').dataset.pic === 'reel'); is('and is what is kept', [has.puts, await on(p)], [['dog', 'reel'], ['av-reel']]); await close();
    const L = await home({ fast: 'dog', delay: 900 }); await L.p.goto(`${at}/people`); await open(L.p); await L.p.locator('[data-k="av-dog"]').click(); await L.p.locator('.sheet footer button').click(); await L.p.waitForSelector('.av-me ~ .note.fail, .note.fail ~ .av-me'); is('refused after Done: the account says so', [(await L.p.innerText('.sheet .note.fail')).trim(), await pic(L.p, '.av-me .face')], ['Lili has this picture already. Choose another one.', 'owl']); await L.close();
  }),

  part('an older movo', async () => {
    const { p, errors, close } = await home({ old: true, others: [someone('aron', 'Ben')] }); let asked = 0; p.on('request', (r) => { if (/account\/picture/.test(r.url())) asked++; }); await p.goto(`${at}/people`); await open(p, null); is('no row, only letters', [await p.locator('.av-edit, [data-k="av-row"]').count(), await p.locator('.face.pic').count(), await p.locator('.sheet .row').first().innerText().then((s) => s.replace(/\s+/g, ' ')), asked], [0, 0, 'N Nora Runs this server', 0]); await look(p, 'older'); ok('older: no errors', !errors.length, errors); await close();
  }),
  part('a newer movo', async () => {
    const { p, close } = await home({ mine: 'dragon', others: [someone('aron', 'Ben', 'constructor')] }); await p.goto(`${at}/people`); await p.waitForSelector('main .row .face'); is('a picture this page doesn\'t know is the letter', [await pic(p, '.side .me .face'), await p.locator('main .row .face').evaluateAll((l) => l.map((n) => n.textContent)), await p.locator('.face.pic').count()], ['letter N', ['N', 'B'], 0]);
    await open(p); is('and nothing says it was chosen', [await on(p), await p.innerText('.av-now b')], [[], 'The letter N']); await p.keyboard.press('Tab'); is('Tab still gets into the group', await focus(p), 'av-cat'); await close();
  }),

  ...[1440, 390].map((width) => part(`long names at ${width}`, async () => {
    const { p, close } = await home({ width, height: 844, name: 'Maximiliana-Alexandrina Featherstonehaugh', others: [someone('a', 'Bartholomew-Christopher', 'popcorn'), someone('b', 'Donaudampfschifffahrtsgesellschaft', 'moon'), someone('c', 'Ő', 'cat')] }); await p.goto(`${at}/people`); await p.waitForSelector('main .row .face.pic'); await open(p, null); await look(p, `long-account-${width}`); await p.locator('.av-edit').click(); await p.waitForSelector('.av-one.gone'); await look(p, `long-${width}`);
    const over = await p.evaluate(() => { const box = document.querySelector('.sheet .in').getBoundingClientRect(), all = [...document.querySelectorAll('.av-one')]; return all.filter((b) => { const s = b.querySelector('small')?.getBoundingClientRect(); return s && (s.left < box.left || s.right > box.right || all.some((o) => { const f = o.querySelector('.face').getBoundingClientRect(); return o !== b && Math.abs(f.top - b.getBoundingClientRect().top) < 5 && s.left < f.right - 1 && s.right > f.left + 1; })); }).map((b) => b.dataset.k); }); is(`${width}: no name lies on another picture`, over, []);
    ok(`${width}: nothing scrolls sideways`, await p.evaluate(() => { const s = document.querySelector('.sheet .in'); return s.scrollWidth <= s.clientWidth; })); await close();
  })),

  // Every place where the letter of a person stood, and each follows when somebody else changes. Only the word "people" comes over the live connection, as from movo
  part('every place follows', async () => {
    const ref = (id) => { const { name, picture } = id === 'nora' ? H.me.person : H.has.people.find((p) => p.id === id); return { id, name, picture }; }, hubs = new Set();
    const ask = () => ({ id: 'r1', titleId: 'dune', kind: 'film', titleName: 'Dune', year: 2021, by: [ref('aron'), ref('dani')], askedAt: '2026-12-30T10:00:00Z', state: 'asked', percent: 0, minutesLeft: null, stuck: null, holdUntil: null, paused: false, seasons: [], episodes: [], qualityId: null, languages: [], release: null, declinedBecause: null, steps: [] }), wish = { seasons: [], episodes: [], qualityId: null, languages: [], start: 'now', startAt: null, folderId: null };
    const talk = () => [{ id: 't1', from: ref('nora'), to: ref('aron'), text: 'Is the one from 1984 fine too?', yes: 'Yes, that one is fine', answer: true, at: '2026-12-30T11:00:00Z' }, { id: 't2', from: ref('nora'), to: ref('lili'), text: 'In English?', yes: 'Yes', answer: null, at: '2026-12-30T12:00:00Z' }];
    const setup = { hasOwner: true, needsCode: false, at: null, far: 'ready', skipped: [], on: null }, H = await home({ mine: 'owl', asks: {
      '/live/negotiate': (r) => r.fulfill({ json: { negotiateVersion: 1, connectionId: 'c', connectionToken: 'c', availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text'] }] } }), '/setup': (r) => r.fulfill({ json: setup }), '/setup/place': (r) => r.fulfill({ json: '' }), '/folders': (r) => r.fulfill({ json: [] }),
      '/catalogue': (r) => r.fulfill({ json: { state: 'fine', key: null, fixed: true, region: 'HU', says: null } }), '/catalogue/scores': (r) => r.fulfill({ json: { imdb: { on: true, state: 'fine' }, omdb: { on: true, state: 'missing' } } }), '/people/aron': (r) => r.fulfill({ json: { person: H.has.people[0], joinedAt: '2026-01-01T10:00:00Z', devices: [], may: { roles: ['member', 'viewer'], change: true, handOver: false } } }), '/requests/person/aron': (r) => r.fulfill({ json: [] }),
      '/requests/r1': (r) => r.fulfill({ json: { request: ask(), mine: false, mayChange: true, mayCancel: true, mayUndo: false, followed: false, swap: false, boss: 'Nora', note: null, askerLeft: null, more: null, wish, was: null, seasons: [], choices: { all: [], default: 'hd', languages: [], folder: null }, folders: [], look: { looking: false, at: null, found: 0, asked: 0, answered: 0, again: null, noIndexer: false }, gets: null, asAsked: null, qualities: [], languages: [], fixes: [], offers: [], parts: [], talk: talk(), questions: [], speed: null, goes: null, free: null, comes: null, fileProblem: null, qualityGone: false, old: null, stays: false, both: null } }),
      '/subtitles/settings': (r) => r.fulfill({ json: { service: 'fine', user: null, used: 0, most: 20, goesOnAt: null, since: null, home: ['en'], skip: true, foreign: true, sounds: false, old: false, all: [{ code: 'en', name: 'English' }, { code: 'de', name: 'German' }], readers: [{ person: ref('aron'), languages: [{ code: 'de', name: 'German' }], sounds: false }], waiting: 0, oldCount: 0, sweep: null, locked: [], last: null, credit: { text: 'Subtitles from', name: 'OpenSubtitles', url: 'https://www.opensubtitles.com' }, key: null, keyFixed: false, keyRefused: false } }),
    } });
    const { p, errors, has, close } = H; await p.routeWebSocket(/\/live/, (ws) => ws.onMessage((m) => { if (/"protocol"/.test(m)) { ws.send('{}\x1e'); hubs.add(ws); } }));
    const all = (where) => p.locator(where).evaluateAll((l) => l.map((n) => n.dataset.pic ?? n.textContent)), give = (id, picture) => { has.people = has.people.map((x) => (x.id === id ? { ...x, picture } : x)); hubs.forEach((ws) => { try { ws.send('{"type":1,"target":"changed","arguments":[["people"]]}\x1e'); } catch { hubs.delete(ws); } }); };
    const place = async (what, path, where, before, after, first) => { give('aron', 'popcorn'); hubs.clear(); await p.goto(`${at}${path}`); await first?.(); await p.locator(where).first().waitFor().catch(async (e) => { await look(p, 'place-missing'); throw e; }); for (let i = 0; !hubs.size && i < 40; i++) await wait(50); is(`${what}: who is who`, await all(where), before); await look(p, `place-${what.replace(/ /g, '-')}`); give('aron', 'reel'); await p.waitForFunction(([w, want]) => JSON.stringify([...document.querySelectorAll(w)].map((n) => n.dataset.pic ?? n.textContent)) === want, [where, JSON.stringify(after)]).catch(() => {}); is(`${what}: follows`, await all(where), after); };
    await place('people', '/people', 'main .row .face', ['owl', 'popcorn', 'ticket', 'L'], ['owl', 'reel', 'ticket', 'L']);
    await place('one person', '/people/aron', 'main .ad-who > .face', ['popcorn'], ['reel']);
    await place('who asked', '/requests/r1', 'main .rb-names .face', ['popcorn', 'ticket'], ['reel', 'ticket']);
    await place('questions and who answered', '/requests/r1', 'main .rq-talk .face', ['owl', 'popcorn', 'owl'], ['owl', 'reel', 'owl']);
    await place('what others read', '/settings/subtitles', '.sheet .row .face', ['popcorn'], ['reel'], () => p.locator('main .row', { hasText: 'Languages' }).first().click());
    await place('pictures somebody gives back', '/people', '.av-one.gone', ['Ben', 'Dani'], ['Dani', 'Ben'], async () => { await p.waitForSelector('main .row .face.pic'); await open(p); });
    H.me.setupDone = false; for (const [what, step, before, after] of [['setup household', 'household', ['popcorn', 'ticket', 'L'], ['reel', 'ticket', 'L']], ['setup owner', 'owner', ['owl'], ['owl']]]) { setup.at = step; await place(what, '/setup', '.row .face', before, after); }
    ok('places: no errors', !errors.length, errors); await close();
  }),
]);
await stop(); console.log(`${good} ok, ${bad} failed`); process.exit(bad ? 1 : 0);
