// Presses two or three things quickly on a slow line, and then asks movo whether it has all of them.
// A page that sends back what it last showed takes the first one back. On a fast line nobody sees that.
//
//   node tools/quick.mjs             every test in tests/quick, on a running stage (tools/README.md)
//   node tools/quick.mjs seasons     only this one
//   --at http://localhost:6710       another stage
//
// A test:   export const at = { case: 'rq-series' }; export default async (t) => { t.slow(); await t.hit(...); await t.rest(); t.is(...); };
//   at              case: what the stage fills in. as and path: somebody else, on another page. late: the first call arrives after the second
//   t.slow()        from here on, what the page asks for takes two seconds
//   t.hit(what)     presses where it is now, as a hand does. When it is locked, once more as soon as it's free
//   t.wait(ms)      t.rest() until nothing is on its way    t.api('GET', '/requests')    t.is(now, wanted, what)
import { createRequire } from 'node:module';
import { readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url)), args = process.argv.slice(2), i = args.indexOf('--at'), stage = i < 0 ? 'http://localhost:6700' : args.splice(i, 2)[1];
const from = process.env.MOVO_PLAYWRIGHT || `${root}web/node_modules/playwright-core`, browser = await createRequire(`${from}/package.json`)(from).chromium.launch();
const LATE = 2000, pause = (ms) => new Promise((r) => setTimeout(r, ms)), all = readdirSync(`${root}tests/quick`).filter((f) => f.endsWith('.mjs')).map((f) => f.slice(0, -4)).sort();

async function go(id, again = 0) {
  const { at, default: test } = await import(`${root}tests/quick/${id}.mjs`), ctx = await browser.newContext({ viewport: { width: 1280, height: 950 } }), page = await ctx.newPage(), calls = []; page.setDefaultTimeout(10_000);
  const world = async () => (await ctx.cookies()).find((c) => c.name === 'stage')?.value;
  let slow = false, first = true, open = 0, wrong, mine;
  await page.route((u) => u.pathname.startsWith('/api/'), async (route) => {
    const q = route.request(), change = q.method() !== 'GET', held = slow && change && first;
    if (slow && change) { first = false; calls.push(`${q.method()} ${new URL(q.url()).pathname.slice(4)} ${q.postData() ?? ''}`.slice(0, 200)); }
    if (!slow) return route.continue();
    open++;
    try { if (at.late && held) await pause(LATE); const a = await route.fetch(); if (!at.late) await pause(LATE); await route.fulfill({ response: a }); } catch { /* the page went on */ } finally { open--; }
  });
  const t = {
    page, wait: pause, slow: () => { slow = first = true; },
    api: async (method, path) => (await page.request.fetch(`${stage}/api${path}`, { method, headers: { 'X-Movo': '1' } })).json(),
    async hit(what) {
      const x = typeof what === 'string' ? page.getByRole('button', { name: what }).first() : what; await x.waitFor();
      if (await x.isDisabled()) { await page.waitForTimeout(50); for (let n = 0; n < 200 && await x.isDisabled(); n++) await pause(50); }
      await x.scrollIntoViewIfNeeded(); const b = await x.boundingBox(); await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    },
    async rest() { for (let calm = 0; calm < 8; calm = open ? 0 : calm + 1) await pause(200); },
    is(now, wanted, what) { const [a, b] = [now, wanted].map((x) => JSON.stringify(x)); if (a !== b) throw new Error(`${what}: movo has ${a} and should have ${b}`); },
  };
  try {
    const r = await page.request.post(`${stage}/stage/case/${at.case}`, { timeout: 120_000 }); if (!r.ok()) throw new Error(`the stage doesn't know "${at.case}"`);
    let { path } = await r.json(); mine = await world(); if (at.as) await page.goto(`${stage}/stage/as/${at.as}`); if (at.path) path = await at.path(t.api);
    await page.goto(stage + path); await page.waitForLoadState('networkidle').catch(() => {}); await test(t); if (!calls.length) throw new Error('nothing was sent, so the test is wrong');
  } catch (e) { wrong = e.message.split('\n')[0]; }
  const lost = mine && mine !== await world(); await ctx.close();
  if (lost) return again < 3 ? go(id, again + 1) : 'its world was given to somebody else four times: too many use the stage at once';
  return wrong && [wrong, ...calls].join('\n       ');
}

let failed = 0;
for (const id of args.length ? args : all) { const wrong = await go(id).catch((e) => `it didn't start: ${e.message.split('\n')[0]}`); if (wrong) failed++; console.log(`${wrong ? 'FAIL' : 'ok  '} ${id}${wrong ? `\n       ${wrong}` : ''}`); }
await browser.close(); console.log(failed ? `${failed} lose something` : 'Nothing is lost'); process.exit(failed ? 1 : 0);
