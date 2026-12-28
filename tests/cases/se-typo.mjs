// A typing mistake finds it, movo says so, and the exact words are one press away
const FIELD = 'Search movies, series and people';
export default async (t) => {
  await t.type(FIELD, 'interstelar');
  await t.see('Showing results for Interstellar.');
  await t.see('Sci-fi, Drama');
  await t.look('mistake');
  await t.press('Search for "interstelar" instead');
  await t.see('Nothing matches "interstelar"');
  await t.see('The nearest titles');
  await t.look('exact');
  await t.press('Try other spellings');
  await t.see('Showing results for Interstellar.');
  // Without the accents, in Hungarian, with the season
  await t.type(FIELD, 'különvalas s2');
  await t.see('Also called Különválás');
  await t.press('Severance');
  await t.see('Season 2');
  await t.press('Back');
  await t.see('Also called Különválás');
  // The year chooses between two of the same name, and a pasted link needs no words
  await t.type(FIELD, 'dune 2021');
  await t.see('Movie 2021');
  await t.type(FIELD, 'https://www.themoviedb.org/movie/438631-dune?language=hu');
  await t.see('1 title');
  await t.see('Dune');
  await t.look('link');
  if (t.real) {
    // Every question says what was typed, and none of them comes with every letter
    const asked = []; t.page.on('request', (r) => { if (r.url().includes('/discover/search')) asked.push(decodeURIComponent(new URL(r.url()).searchParams.get('q'))); });
    await t.page.locator(`[aria-label="${FIELD}"]`).fill(''); await t.page.keyboard.type('paddington', { delay: 40 });
    await t.see('Paddington 2');
    await t.page.waitForTimeout(600);
    t.is(asked, ['paddington'], 'questions to movo');
  }
};
