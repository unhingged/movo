// What several tests about people need in the real app
const X = { 'X-Movo': '1' };

/** An invite from Nóra, and then nobody is signed in any more. */
export async function invite(t, more = {}) {
  await t.as('nora', 'people');
  const made = await t.api('POST', '/invites', { role: 'member', limit: { count: 5, per: 'week' }, skipsApproval: false, times: 1, endsAt: new Date(await now(t) + 7 * 864e5).toISOString(), ...more });
  // The page that is still open asks movo now and then, and would be refused once its cookie is gone
  await t.page.goto('about:blank');
  await nobody(t);
  return made;
}
export const nobody = (t) => t.page.context().clearCookies({ name: /^(?!stage$)/ });
export const now = async (t) => Date.parse((await (await t.page.request.get(`${t.at}/stage/state`)).json()).now);
export const later = (t, minutes) => t.page.request.post(`${t.at}/stage/clock/${minutes}`);
/** What movo wrote, the newest first. */
export const letters = async (t) => (await (await t.page.request.get(`${t.at}/stage/letters`)).json()).reverse();
/** Opens the part of a link behind the address, so it works on every stage. */
export const open = async (t, link) => { const at = new URL(link); await t.page.goto('about:blank'); await t.page.goto(t.at + at.pathname + at.hash); };

/** Asks as somebody who has no cookie, and says the answer's code. */
export async function stranger(t, method, path, data) {
  const stage = (await t.page.context().cookies()).find((c) => c.name === 'stage'), other = await t.page.context().browser().newContext();
  try {
    if (stage) await other.addCookies([stage]);
    const r = await other.request.fetch(`${t.at}/api${path}`, { method, headers: X, data }), body = await r.json().catch(() => null);
    return r.ok() ? body : { refused: body?.code ?? r.status() };
  } finally { await other.close(); }
}

/** The prototype shows two screens in some use cases, and the second lies on top of the first. */
export const first = (t) => t.proto(() => { Movo.stage.screens.length = 1; Movo.stage.draw(); [...document.querySelectorAll('.slot')].slice(1).forEach((s) => s.remove()); });
