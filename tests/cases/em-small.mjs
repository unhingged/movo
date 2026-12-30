import { nothing } from './_empty.mjs';

// The short strip: a filter, a search and a list of sites that fit nothing, and a window with nobody to ask
export default async (t) => {
  const kind = await t.page.evaluate((s) => document.querySelector(s).querySelectorAll('.em').length, t.scope); t.is(kind, 0, 'empty pages in a full library');
  await t.press('Not complete');
  await t.choose('Genre', 'Romance');
  await nothing(t, 'strip', 'Nothing fits these filters');
  await t.look('filter');
  await t.press('Show everything');
  await t.gone('Nothing fits these filters');

  await t.go('search');
  await t.type('Search movies, series and people', 'zzkqx');
  await nothing(t, 'strip', 'Nothing matches "zzkqx"');
  await t.look('search');
  // The same strip stays while somebody types on, so nothing flickers
  await t.page.evaluate((s) => { document.querySelector(s).querySelector('.em canvas').movoSame = true; }, t.scope);
  await t.type('Search movies, series and people', 'zzkqxy');
  await nothing(t, 'strip', 'Nothing matches "zzkqxy"');
  t.is(await t.page.evaluate((s) => !!document.querySelector(s).querySelector('.em canvas').movoSame, t.scope), true, 'the same strip');

  await t.go('indexers');
  await t.press('Add an indexer');
  await t.type('Find a site', 'zzkqx');
  await nothing(t, 'strip', 'No site fits');
  await t.look('sites');
  await t.press('Clear the filters');
  await t.see('600 sites');
};
