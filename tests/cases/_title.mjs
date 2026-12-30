/* What several tests about the page of a title and about keys need */
export const TRAILER = 'Play the trailer, from YouTube', CLOSE = 'Close the trailer';

/** What has the keyboard, by its fuller name when it has one. */
export const focused = (t) => t.page.evaluate(() => { const e = document.activeElement; return (e?.getAttribute('aria-label') || e?.innerText || e?.tagName || '').trim(); });
export async function focus(t, wanted, what) { let is; for (let i = 0; i < 25; i++) { is = await focused(t); if (is === wanted) return; await t.page.waitForTimeout(80); } t.is(is, wanted, what ?? 'what has the keyboard'); }

/** movo and the prototype read a key from what was copied. The prototype has made one up. */
export async function paste(t, key) {
  if (t.real) await t.page.evaluate((k) => navigator.clipboard.writeText(k), key);
  await t.press('Paste the key');
}

/** The first part like this on the web page. The prototype has a phone beside it. */
export const part = (t, q, read) => t.page.evaluate(([s, q, read]) => { const e = document.querySelector(s).querySelector(q); return e && new Function('e', `return ${read}`)(e); }, [t.scope, q, read]);
export const parts = (t, q) => t.page.evaluate(([s, q]) => document.querySelector(s).querySelectorAll(q).length, [t.scope, q]);

/** Nothing sticks out on the right, and nothing was asked of the internet but the made-up trailer. */
export async function tidy(t) {
  t.is(await part(t, 'main', 'e.scrollWidth - e.clientWidth'), 0, 'points to scroll sideways');
  if (t.real) t.is(t.youtube.strays, [], 'asked of the internet');
}
