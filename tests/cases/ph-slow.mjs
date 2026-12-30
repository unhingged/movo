// The server is too slow for this film, and a smaller picture helps
import { plays } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('The server can\'t keep up'); await t.press('Take the small picture'); await t.gone('The server can\'t keep up'); await t.see('Converted. You chose a smaller picture'); await plays(t);
};
