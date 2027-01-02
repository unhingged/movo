// "lists" comes from movo once it has saved what it heard, and somebody has a list that lacks some of it. An open list is asked again one time and nothing else is, nothing that stood there moves or
// is drawn anew, and a page in front of it, such as a film, asks nothing.   node tests/lists.mjs
import { app, at, calm, soon, stop } from './_open.mjs';

let good = 0, bad = 0;
const is = (what, saw, want) => { if (JSON.stringify(saw) === JSON.stringify(want)) good++; else { bad++; console.log(`FAIL ${what}: ${JSON.stringify(saw)}, and not ${JSON.stringify(want)}`); } };
const standing = { kind: 'none', requestId: null, state: null, seasonsHere: 0, seasonsMissing: 0, percent: 0, stuck: null, holdUntil: null, paused: false };
const card = (id) => ({ id, kind: 'movie', name: `Film ${id}`, year: 2020, overview: '', rating: 7, genres: ['Drama'], hasPoster: false, hasBackdrop: false, hasLettering: false, standing }), some = (row, n) => Array.from({ length: n }, (_, i) => card(`${row}-${i}`));
const rows = ['new', 'trending', 'movies', 'series', 'soon'].map((key) => ({ key, name: `Row ${key}`, titles: some(key, 24) })), asked = [], hubs = new Set();
const { page, errors, close } = await app({ asks: {
  '/live/negotiate': (r) => r.fulfill({ json: { negotiateVersion: 1, connectionId: 'c', connectionToken: 'c', availableTransports: [{ transport: 'WebSockets', transferFormats: ['Text'] }] } }),
  '/discover': (r) => r.fulfill({ json: { lead: [], rows, oldSince: null, popular: [] } }),
} });
page.on('request', (r) => { const u = new URL(r.url()); if (u.pathname.startsWith('/api/')) asked.push(u.pathname.slice(4)); });
await page.routeWebSocket(/\/live/, (ws) => ws.onMessage((m) => { if (/"protocol"/.test(m)) { ws.send('{}\x1e'); hubs.add(ws); } }));
const say = () => { asked.length = 0; hubs.forEach((ws) => ws.send('{"type":1,"target":"changed","arguments":[["lists"]]}\x1e')); };
/** What movo was asked since it said so, a second after the first question. */
const since = async () => { await soon(() => asked.length, (n) => n); await page.waitForTimeout(1000); return [...asked]; };

await page.goto(`${at}/discover`); await page.waitForSelector('[data-shelf="series"] .me-card, [data-shelf="series"] a'); await soon(() => hubs.size, (n) => n); await calm(page);
// Somebody is in the middle of the page and of a row, with the keyboard on a film
await page.evaluate(() => {
  const main = document.querySelector('main'), row = document.querySelector('[data-shelf="series"]'); main.scrollTop = 500; row.scrollLeft = 700; row.querySelectorAll('a')[6].focus({ preventScroll: true });
  const w = window; w.was = [...document.querySelectorAll('[data-shelf] > *')]; w.changes = []; new MutationObserver((l) => w.changes.push(...l.map((m) => `${m.type} ${m.target.nodeName} ${m.target.className}`))).observe(main, { subtree: true, childList: true, characterData: true });
});
const stands = () => page.evaluate(() => { const row = document.querySelector('[data-shelf="series"]'); return [document.querySelector('main').scrollTop, row.scrollLeft, document.activeElement.textContent.includes('series-6'), window.was.every((n) => n.isConnected), document.querySelectorAll('[data-shelf] > *').length]; });
const before = await stands();
say(); is('one question for the open list, and none for anything else', await since(), ['/discover']);
is('the same answer changes nothing', [await stands(), await page.evaluate(() => window.changes)], [before, []]);
rows[0].titles.unshift(card('late')); say(); await page.waitForSelector('[data-shelf="new"] >> text=Film late');
is('a film that was missing comes, and everything else stays', await stands(), [...before.slice(0, 4), before[4] + 1]);

await page.evaluate(() => document.activeElement.click()); await page.waitForURL('**/title/**'); await page.waitForTimeout(500);
say(); await page.waitForTimeout(1500); is('with another page in front nothing is asked', asked.filter((p) => p === '/discover'), []);
await page.goBack(); await page.waitForSelector('[data-shelf="new"]'); is('and once when somebody comes back', (await since()).filter((p) => p === '/discover'), ['/discover']);
is('no errors', errors, []);
await close(); await stop();
console.log(`${good} fine, ${bad} failed`); process.exit(bad ? 1 : 0);
