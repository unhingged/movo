// The file has gone. Trying again works
import { plays } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('The file isn\'t there'); await t.see('Nóra can see in Health what is wrong.');
  await t.press('Try again'); await t.gone('The file isn\'t there');
  await plays(t);
};
