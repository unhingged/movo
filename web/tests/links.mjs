// movo in Docker, opened at localhost as the guide says. There no link can lead to another device until somebody types the computer's address, and movo asks for its code.   node tests/links.mjs
import { app, at, stop } from './_open.mjs';

let good = 0, bad = 0;
const is = (what, value, wanted) => { if (JSON.stringify(value) === JSON.stringify(wanted)) good++; else { bad++; console.log(`FAIL ${what}: ${JSON.stringify(value)} instead of ${JSON.stringify(wanted)}`); } };
const HERE = 'http://localhost:6686', HOME = 'http://192.168.1.20:6686', no = (code, message) => ({ status: 422, json: { code, message, field: 'address' } });

/** A movo that knows no address until somebody types one. */
async function open(what, path, asks, look, role = 'owner') {
  const said = [], where = () => (said.at(-1)?.ok ? { base: HOME, reach: 'home' } : { base: HERE, reach: 'unknown' }), json = (of) => (r) => r.fulfill({ json: of(where(), r) });
  const { page, errors, close } = await app({ role, asks: {
    '/session': json(() => ({ jellyfin: false, email: true, owner: 'Nóra', helpers: [], on: null })), '/invites': json(({ base, reach }, r) => (r.request().method() === 'POST' ? LINK(base, reach) : [])),
    '/invites/i1/link': json(({ base, reach }) => LINK(base, reach)), '/account/address': json(({ base, reach }) => ({ address: base, reach })),
    '/people': json(() => [{ id: 'nora', name: 'Nóra', email: null, role: 'owner', skipsApproval: true, limit: null, via: 'movo', seenAt: null }, { id: 'aron', name: 'Áron', email: 'aron@example.com', role: 'member', skipsApproval: false, limit: null, via: 'movo', seenAt: null }]),
    '/people/aron/password': json(({ base, reach }) => ({ link: `${base}/new-password#s3`, code: '123456', reach, endsAt: '2030-01-01T00:00:00Z', email: 'aron@example.com' })),
    '/server/home': (r) => {
      const { address, anyway } = r.request().postDataJSON(), answer = /localhost/.test(address) ? no('address', 'This is this computer again.') : !anyway ? no('unreachable', "movo couldn't reach itself there.") : { json: {} };
      said.push({ address, anyway, ok: !answer.status }); return r.fulfill(answer);
    }, ...asks,
  } });
  try { await page.goto(`${at}${path}`); await look({ page, said, press: (name) => page.getByRole('button', { name, exact: true }).click(), see: (text) => page.getByText(text).first().waitFor(), count: (css) => page.locator(css).count() }); is(`${what}: errors on the page`, errors, []); }
  catch (e) { bad++; console.log(`FAIL ${what}: ${e.message.split('\n')[0]}`); } finally { await close(); }
}
const LINK = (base, reach) => ({ secret: 's3', link: `${base}/join/ABCD#s3`, reach, invite: { id: 'i1', code: 'ABCD', role: 'member', limit: null, skipsApproval: false, times: 1, used: 0, madeAt: '2026-01-01T00:00:00Z', endsAt: '2026-01-08T00:00:00Z', by: null, sentTo: null, may: true } });

/** The same in all three sheets: it says so, shows no code to scan, refuses what can't work, and goes on with the address. */
async function known(what, { page, said, press, see, count }) {
  await see('This only works on this computer'); is(`${what}: a code to scan`, await count('.ad-qr'), 0); is(`${what}: by email`, await page.getByRole('button', { name: /^Send/ }).count(), 0);
  const field = page.getByLabel("This computer's address at home");
  await field.fill('localhost:6686'); await press('Use this address'); await see('This is this computer again.'); is(`${what}: localhost anyway`, await page.getByRole('button', { name: 'Use it anyway' }).count(), 0);
  await field.fill(' 192.168.1.20 '); await press('Use this address'); await see("movo couldn't reach itself there."); await press('Use it anyway');
  await page.waitForSelector('.ad-qr'); is(`${what}: what movo was told`, said, [{ address: 'localhost:6686', anyway: false, ok: false }, { address: '192.168.1.20', anyway: false, ok: false }, { address: '192.168.1.20', anyway: true, ok: true }]);
  is(`${what}: the question is gone`, await page.getByText('This only works on this computer').count() + await field.count(), 0);
}
const setup = (view) => ({ '/setup': (r) => r.fulfill({ json: { hasOwner: false, at: null, far: null, skipped: [], ...view } }), '/me': (r) => r.fulfill({ json: { person: null, setupDone: false, serverName: 'movo', version: '0.1.0' } }) });

try {
  await open('an invite', '/people', {}, async (t) => { await t.press('Invite'); await t.press('Create link'); await known('an invite', t); await t.see(`${HOME}/join/ABCD#s3`); await t.page.getByLabel('Or send it by email').waitFor(); });
  await open('a password link', '/people/aron', { '/people/aron': (r) => r.fulfill({ json: { person: { id: 'aron', name: 'Áron', email: 'aron@example.com', role: 'member', skipsApproval: false, limit: null, via: 'movo', seenAt: null }, joinedAt: '2026-01-01T00:00:00Z', devices: [], may: { roles: ['member', 'viewer'], change: true, handOver: false } } }) }, async (t) => {
    await t.page.getByText('Make a link for a new password').click(); await t.page.getByRole('dialog').getByRole('button', { name: 'Make a link' }).click(); await known('a password link', t); await t.see(`${HOME}/new-password#s3`); await t.page.getByRole('button', { name: 'Send by email' }).waitFor();
  });
  const account = { '/account': (r, me) => r.fulfill({ json: { person: me.person, hasPassword: true, mayLeave: false, devices: [] } }) }, phone = (t) => t.page.getByText('Sign in on your phone').click();
  await open('a phone', '/people', account, async (t) => { await t.page.locator('.side').getByText('Nóra').click(); await phone(t); await known('a phone', t); await t.see('192.168.1.20:6686'); });
  // Only whoever runs movo may say where it is
  await open("a member's phone", '/account', account, async (t) => { await phone(t); await t.see("Open movo by this computer's address in your network"); is("a member's phone: a field", await t.count('.ad-where, .ad-qr'), 0); }, 'member');

  for (const on of ['docker', 'mac']) await open(`the code, on ${on}`, '/setup', setup({ needsCode: true, on }), async ({ page, press, see, count }) => {
    await press('Get started'); await page.getByLabel("Code from movo's window").waitFor(); await see('Only whoever started movo can see this code.'); is(`the code, on ${on}: another device`, await page.getByText('another device').count(), 0);
    is(`the code, on ${on}: the command`, await count('.su-show code'), on === 'docker' ? 1 : 0); is(`the code, on ${on}: the window`, await page.getByText('in the window movo runs in').count(), on === 'docker' ? 0 : 1);
    if (on === 'docker') { await page.context().grantPermissions(['clipboard-read', 'clipboard-write']); await press('Copy the command'); await see('Copied'); is('what was copied', await page.evaluate(() => navigator.clipboard.readText()), 'docker logs movo'); }
  });
  await open('no code', '/setup', setup({ needsCode: false, on: null }), async ({ page, press, count }) => { await press('Get started'); await page.getByLabel('Your name').waitFor(); is('no code: the field', await page.getByLabel("Code from movo's window").count() + await count('.su-show'), 0); });
} finally { await stop(); }
console.log(`${good} fine, ${bad} not`); process.exit(bad ? 1 : 0);
