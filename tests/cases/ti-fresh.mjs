// A film nobody has scored: the page says so, and asking means waiting for the day
import { tidy } from './_title.mjs';

export default async (t) => {
  await t.see('Night Ferry'); await t.see('No scores yet'); await t.see('Not out yet');
  await t.gone('Information courtesy of IMDb'); await t.gone('OMDb');
  await t.look('title'); await tidy(t);
  await t.press('More about it');
  await t.see('More about Night Ferry');
  await t.look('about');
  await t.press('Close');
  await t.press('Get it');
  await t.see('It comes out on 14 January 2027.');
  await t.look('sheet');
};
