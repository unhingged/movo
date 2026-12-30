// The file has gone. Trying again works once it is back
import { plays } from './_play.mjs';

export const refused = [422];
export default async (t) => {
  await t.see('The file isn\'t there'); await t.see('movo knows Interstellar, but can\'t open its file any more.'); await t.see('Nóra can see in Health what is wrong.');
  await t.look('gone');
  await t.press('Try again'); await t.gone('The file isn\'t there');
  await plays(t);
};
