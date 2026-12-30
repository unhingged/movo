// The server converts as many films as it may. Trying again works
import { plays } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('The server is busy'); await t.see('and this phone needs this one converted too.');
  await t.press('Try again'); await t.gone('The server is busy');
  await plays(t);
};
