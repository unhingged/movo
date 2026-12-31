// Áron had the popcorn and goes back to the letter. Nobody can take a letter away, and the popcorn is free again
import { chosen, corner } from './_faces.mjs';

export default async (t) => {
  await t.press('Áron'); await t.press('Picture'); await chosen(t, 'Popcorn');
  await t.press('Only the letter'); await chosen(t, 'The letter Á');
  await t.look('letter');
  await t.press('Done'); await t.see('Picture The letter Á'); await t.press('Done');
  t.is(await corner(t), 'Á', 'the corner');
  if (t.real) t.is((await t.api('GET', '/me')).person.picture, null, 'Áron on the server');

  await t.as('lili', 'discover');
  await t.press('Lili'); await t.see('Picture The letter L'); await t.press('Picture');
  await t.press('Popcorn'); await chosen(t, 'Popcorn');
  await t.look('lili');
  if (t.real) t.is((await t.api('GET', '/account/pictures')).taken.map((x) => [x.picture, x.person.id]), [['owl', 'nora']], 'what is taken');
};
