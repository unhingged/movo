// Lili narrows Discover down: a series from the 2020s on Disney+. What is chosen stays on the page and in the address
export default async (t) => {
  await t.see('Popular this week');
  await t.press('Filters');
  await t.see('What they have in Hungary, from JustWatch.');
  await t.look('open');
  await t.press('Series');
  await t.press('2020s');
  await t.press('Disney+');
  await t.see('Show 4 titles');
  await t.look('chosen');
  await t.press('Show 4 titles');
  await t.see('4 titles');
  await t.see('Most popular first');
  t.is(await t.count('Bluey'), 0, 'a series from 2018');
  await t.look('narrowed');
  if (t.real) {
    const p = new URL(t.page.url()).searchParams;
    t.is([p.get('kind'), p.get('year'), !!p.get('service')], ['series', '2020s', true], 'the address');
    // Back from a title comes back to the same list
    await t.press('Andor');
    await t.page.waitForURL(/\/title\//);
    await t.page.goBack();
    await t.see('4 titles');
    await t.page.reload();
    await t.see('On Disney+');
    await t.see('4 titles');
  }

  // One goes, and the others stay
  await t.press('Remove Series');
  await t.see('On Disney+');
  await t.look('one less');
  await t.press('Remove On Disney+');
  await t.press('Remove 2020s');
  await t.see('Popular this week');
  t.is(await t.count('Clear all'), 0, 'Clear all without a filter');

  // By rating the best come first, by language the most popular
  await t.press('Filters');
  await t.press('8 or better');
  await t.press('Show');
  await t.see('Best rated first');
  await t.look('rating');
  await t.press('Filters, 1 chosen');
  await t.choose('The language it was made in', 'French');
  await t.press('Show 1 title');
  await t.see('Most popular first');
  await t.see('Portrait of a Lady on Fire');
  await t.look('language');

  // Nothing fits, and it says so before the sheet closes
  await t.press('Filters, 2 chosen');
  await t.press('Before 1980');
  await t.see('Nothing fits');
  await t.look('nothing in the sheet');
  await t.press('Close');
  await t.see('Take one away, or show everything.');
  await t.look('nothing');
  await t.press('Show everything');
  await t.see('Popular this week');
  if (t.real) t.is(new URL(t.page.url()).search, '', 'the address without filters');

  // The genre alone looks as it always did
  await t.choose('Genre', 'Sci-fi');
  await t.see('best rated first');
  t.is(await t.count('Clear all'), 0, 'Clear all with only a genre');
  await t.look('genre');
};
