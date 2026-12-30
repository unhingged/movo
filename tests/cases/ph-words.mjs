// A language that somebody reads and that is missing is found while the film goes on
import { plays } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await plays(t); await t.press('Find German movo looks for some that fit this copy.'); await t.see('Looking for German'); await plays(t);
  await t.see('movo found them just now'); await t.gone('Looking for German');
  t.is(await t.page.locator(`${t.scope} .wp-few [aria-checked="true"] b`).first().textContent(), 'German', 'the chosen subtitles');
  await t.press('Another language'); await t.see('Find French'); await t.see('Find Spanish');
};
