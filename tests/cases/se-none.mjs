// Nothing found: what movo tried, what comes nearest, and what to do next
export default async (t) => {
  await t.type('Search movies, series and people', 'zzkqx');
  await t.see('Nothing matches "zzkqx"');
  await t.see('movo asked the movie database for titles and people, also with other spellings.');
  await t.look('nonsense');
  await t.type('Search movies, series and people', 'her 2049');
  await t.see('Nothing matches "her 2049"');
  await t.see('The nearest titles');
  await t.see('Blade Runner 2049');
  await t.type('Search movies, series and people', 'https://www.themoviedb.org/movie/99999999');
  await t.see('The movie database has no title with this link or number.');
  await t.look('link');
  await t.press('Clear the search');
  await t.see('Popular now');
};
