// The library forgives the same mistakes
export default async (t) => {
  await t.type('Find in the library', 'amelie');
  await t.see('1 title');
  await t.see('Amélie');
  await t.look('found');
  await t.type('Find in the library', 'budapest hotl');
  await t.see('The Grand Budapest Hotel');
  await t.gone('Amélie');
  // One wrong letter in the only word there is. movo says what it took instead
  await t.type('Find in the library', 'spirted');
  await t.see('Showing results for Spirited Away');
  await t.see('2001');
  await t.look('meant');
  await t.type('Find in the library', 'shogun');
  await t.see('Nothing here matches "shogun"');
  await t.look('nothing');
  await t.press('Search everywhere');
  await t.see('Get it');
  await t.look('everywhere');
};
