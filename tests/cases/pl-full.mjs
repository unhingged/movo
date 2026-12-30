// The server converts as many films as it may
import { plays } from './_play.mjs';

export const refused = [422];
export default async (t) => {
  await t.see('The server is busy'); await t.see('Try again in a while.');
  await t.look('busy');
  await t.press('Try again'); await t.gone('The server is busy');
  await plays(t);
};
