// A film that is here: what it is, whether it is good, whether it is here and what one can do, before anything else
import { part, parts, tidy } from './_title.mjs';

export default async (t) => {
  await t.see('2014'); await t.see('2 h 49 min'); await t.see('12+');
  for (const s of ['IMDb: 8.7 of 10, 2.4M votes', 'Rotten Tomatoes: 73% of critics', 'Metacritic: 74 of 100']) t.is(await parts(t, `.ti-score[aria-label^="${s}"][target=_blank]`), 1, s);
  await t.see('Ready to watch'); await t.see('Watch'); await t.see('The trailer comes from YouTube, only when you press it.');
  await t.see('Your copy'); await t.see('English and Hungarian');
  await t.see('Information courtesy of IMDb. Used with permission. Scores from the OMDb API, CC BY-NC 4.0. Trailers come from YouTube. Nothing is asked there until you press Trailer.');
  await t.look('title');
  await tidy(t);
  // The picture and the lettering are there, and the name for whoever can't see them
  t.is([await part(t, '.ti-wide img', 'e.naturalWidth > 1000'), await part(t, '.ti-logo img', 'e.naturalWidth > 200'), await part(t, 'h1.ti-logo .ti-sr', 'e.textContent')], [true, true, 'Interstellar'], 'the picture, the lettering and the name');

  await t.press('More about it');
  await t.see('More about Interstellar'); await t.see('From 12, in Hungary'); await t.see('Syncopy'); await t.see('Won 1 Oscar');
  t.is(await t.count('Add Rotten Tomatoes'), 0, 'offers to add scores that are here already');
  await t.look('about');
  await t.press('Close');
  await t.gone('More about Interstellar');

  // Without scores from anywhere but TMDB
  if (!t.real) return;
  await t.api('PUT', '/catalogue/scores', { imdb: false, omdb: false });
  await t.page.reload();
  await t.see('TMDB'); await t.gone('Rotten Tomatoes'); await t.gone('Information courtesy of IMDb'); await t.gone('OMDb');
};
