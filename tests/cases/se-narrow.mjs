// Only a kind, only people, only what is here
export default async (t) => {
  await t.type('Search movies, series and people', 'shogun');
  await t.see('1 title');
  await t.press('In the library', { inside: 'Series' });
  await t.see('It isn\'t in the library.');
  await t.look('not here');
  await t.press('Look everywhere');
  await t.see('Drama');
  await t.type('Search movies, series and people', 'be');
  await t.see('3 titles and 3 people');
  await t.look('all');
  await t.press('Series', { inside: 'In the library' });
  await t.see('2 titles');
  await t.gone('Before Sunrise');
  await t.look('series');
  await t.press('People', { inside: 'In the library' });
  await t.see('Ben Whishaw');
  await t.gone('With them in it');
  await t.look('people');
  await t.press('In the library', { inside: 'Series' });
  await t.see('Before Sunrise');
  await t.see('1 title');
  await t.look('library');
};
