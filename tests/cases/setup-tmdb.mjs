// The key for the movie database, in the first setup: three steps, a key that isn't one, a refused one, then the right one. Left out, the last page says so
import { paste } from './_title.mjs';

export default async (t) => {
  await t.see('Where should movo look things up?'); await t.see('Make a free account'); await t.see('Ask for a key'); await t.see('Copy it here');
  await t.look('step');
  await t.type('Your key', 'short'); t.refused(422); await t.press('Check and continue');
  await t.see("This doesn't look like a key from TMDB.");
  await t.type('Your key', '00001111222233334444555566667777'); t.refused(422); await t.press('Check and continue');
  await t.see("TMDB doesn't accept this key.");
  await t.look('refused');
  await t.type('Your key', '');
  // Left out first
  await t.press('Skip for now');
  await t.see('Where are your movies and series?');
  await t.press('Movie database');
  await t.see('Where should movo look things up?');
  await paste(t, 'f3a91c5e7b2d4860a1c9e4d75b8036f2');
  await t.press('Check and continue');
  await t.see('Where are your movies and series?');
  await t.press('Movie database');
  await t.see('The key works');
  await t.look('works');
  if (t.real) { const c = await t.api('GET', '/catalogue'); t.is([c.state, JSON.stringify(c).includes('f3a91c5e')], ['fine', false], 'the key'); }
};
