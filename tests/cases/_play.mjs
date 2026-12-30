// What the tests about watching need
/** The controls of the player leave after three seconds, and come with a movement. */
export async function wake(t) { await t.page.mouse.move(700, 300); await t.page.mouse.move(712, 306, { steps: 3 }); }
export const key = async (t, k) => { await t.page.keyboard.press(k); await t.page.waitForTimeout(120); };
/** How a button of the player is called now: "Pause" while it plays. */
export async function has(t, name) { await wake(t); t.step = `a button "${name}"`; await t.find(name); }
/** Chrome starts nothing by itself on a page that was opened by its address, and Safari does when the film has no sound. In the prototype it plays already. */
export async function start(t) {
  if (!t.real) return;
  t.step = 'the film is ready'; await t.page.waitForFunction(() => { const v = document.querySelector('.wp video'); return v && v.readyState > 2; }, null, { timeout: 9000 }); await t.page.waitForTimeout(300);
  await wake(t); if (await t.page.evaluate(() => document.querySelector('.wp video').paused)) await t.press('Play');
  await t.page.mouse.move(700, 300);
}
/** It plays: the time moves on. */
export async function plays(t) {
  t.step = 'the film plays'; await wake(t);
  const at = () => t.page.evaluate((s) => Number(document.querySelector(s).querySelector('.wp-bar')?.getAttribute('aria-valuenow')), t.scope), from = await at(), until = Date.now() + 9000;
  while (!((await at()) > from)) { if (Date.now() > until) throw new Error(`the film stands still at ${from} seconds`); await t.page.waitForTimeout(150); }
}
