// A small picture stands above the finger on the bar, with the time and the chapter. Letting go plays from there
import { place, shape, wake } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  t.is(await shape(t), 'wide', 'how it lies'); await t.see('23:30');
  const pic = t.page.locator(`${t.scope} .wp-cut img`); if (!await pic.evaluate((i) => i.complete && i.naturalWidth > 0)) throw new Error('the small picture is empty');
  await wake(t); t.step = 'pull along the bar'; const b = await t.page.locator(`${t.scope} .wp-bar`).boundingBox(), x = b.x + b.width / 2, y = (v) => b.y + b.height * v; // the phone stands in the test, so the bar runs from the top to the bottom
  await t.page.mouse.move(x, y(.3)); await t.page.mouse.down(); await t.page.mouse.move(x, y(.7), { steps: 5 }); t.is(await t.page.locator(`${t.scope} .wp-peek`).getAttribute('data-on') !== null, true, 'the small picture');
  await t.page.mouse.up(); const at = await place(t); if (Math.abs(at - 47 * 60 * .7) > 60) throw new Error(`it went to ${at} seconds`);
};
