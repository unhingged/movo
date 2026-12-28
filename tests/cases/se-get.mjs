// The best match has the button this person needs
export default async (t) => {
  await t.press('Search movies, series and people');
  await t.type('Search movies, series and people', 'dune');
  await t.see('Sci-fi, Action');
  await t.look('found');
  await t.press('Ask for it');
  await t.see('Nóra gets a message and decides.');
  await t.press('Ask');
  await t.see('Nóra hears about Dune');
  await t.see('Waiting for approval');
  await t.look('asked');
  if (t.real) t.is((await t.api('GET', '/requests')).waiting.lines.some((x) => x.titleName === 'Dune'), true, 'Dune was asked for');
  // A viewer is never offered to ask
  await t.as('mate', 'search');
  await t.type('Search movies, series and people', 'dune');
  await t.see('Sci-fi, Action');
  t.is(await t.count('Ask for it'), 0, 'Ask for it');
  await t.look('viewer');
};
