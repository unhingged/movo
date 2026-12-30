// movo doesn't answer in the middle of a film. The place is kept
import { plays } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('No connection to movo'); await t.see('Your place is kept'); await t.press('Try now'); await t.gone('No connection to movo'); await plays(t);
};
