// What the tests about watching on a phone need. The phone is 402 by 874 points, and the picture stands upright at the top of it
/** Where a finger lands on the picture: 0 is its left edge, 1 its right one. */
const spot = async (t, at) => { const b = await t.page.locator(`${t.scope} .wp-touch`).boundingBox(); return [b.x + b.width * at, b.y + b.height * .3]; }; // between the buttons at the top and the ones in the middle
export async function tap(t, at = .5) { t.step = `press the picture at ${at}`; await t.page.mouse.click(...await spot(t, at)); await t.page.waitForTimeout(80); }
/** Two quick presses in one go. Two single ones can be too far apart on a slow computer, and then they are two presses. */
export async function twice(t, at) { t.step = `press the picture twice at ${at}`; await t.page.mouse.dblclick(...await spot(t, at)); await t.page.waitForTimeout(80); }
export const shape = (t) => t.page.locator(`${t.scope} .wp`).getAttribute('data-shape');
export const shown = (t) => t.page.locator(`${t.scope} .wp`).getAttribute('data-ui');
/** The place in the film, in seconds. */
export const place = async (t) => +(await t.page.locator(`${t.scope} .wp-bar`).getAttribute('aria-valuenow'));
/** The buttons leave after three seconds and come with a press. */
export async function wake(t) { if (await shown(t) !== 'on') await tap(t); }
export async function plays(t) { t.step = 'the film plays'; const a = await place(t); for (let i = 0; i < 60 && await place(t) <= a; i++) await t.page.waitForTimeout(100); if (await place(t) <= a) throw new Error('the time stands still'); }
/** Pulls the picture down by so many points. */
export async function pull(t, by) { t.step = 'pull the picture down'; const [x, y] = await spot(t, .5); await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.mouse.move(x, y + by / 2, { steps: 4 }); await t.page.mouse.move(x, y + by, { steps: 4 }); await t.page.mouse.up(); await t.page.waitForTimeout(150); }
/** Holds something for longer than a press. */
export async function hold(t, name) { t.step = `hold "${name}"`; const e = await t.find(name); await e.scrollIntoViewIfNeeded(); const b = await e.boundingBox(); await t.page.mouse.move(b.x + 30, b.y + 30); await t.page.mouse.down(); await t.page.waitForTimeout(700); await t.page.mouse.up(); await t.page.waitForTimeout(120); }
