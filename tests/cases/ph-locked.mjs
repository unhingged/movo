// Nothing on the picture can be pressed until somebody presses Unlock
import { place, plays, tap } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await plays(t); await t.see('The screen is locked'); await t.gone('Season 1, episode 9');
  const a = await place(t); await t.page.waitForTimeout(400); await tap(t, .9); await tap(t, .9); const b = await place(t); if (b > a + 8) throw new Error(`two presses went from ${a} to ${b}`);
  await t.page.keyboard.press('ArrowRight'); if (await place(t) > a + 8) throw new Error('a key went on');
  if (!await t.page.locator(`${t.scope} .wp-locked`).isVisible()) await tap(t); await t.press('Unlock'); await t.gone('The screen is locked'); await t.see('Season 1, episode 9'); await t.press('Lock the screen'); await t.see('The screen is locked');
};
