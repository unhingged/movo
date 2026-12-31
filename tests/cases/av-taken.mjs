// Áron wants the owl, but Nóra has it. Áron takes the moon instead, and then the popcorn is free for Nóra
import { chosen, corner, tap } from './_faces.mjs';

export default async (t) => {
  t.is(await corner(t), '', 'the corner has a picture');
  await t.press('Áron'); await t.see('Picture Popcorn');
  await t.press('Picture'); await chosen(t, 'Popcorn');
  await t.look('taken');
  await tap(t, 'Owl. Nóra has this one'); await t.see('Nóra has this one'); await chosen(t, 'Popcorn');
  // Somebody asks for it all the same, or was quicker than this page knows
  if (t.real) {
    const r = await t.page.request.put(`${t.at}/api/account/picture`, { headers: { 'X-Movo': '1' }, data: { picture: 'owl' } }), said = await r.json();
    t.is([r.status(), said.code, said.field, said.message], [409, 'picture-taken', 'picture', 'Nóra has this picture already. Choose another one.'], 'the owl');
    t.is((await t.api('GET', '/me')).person.picture, 'popcorn', 'Áron still has the popcorn');
  }
  await t.press('Moon'); await chosen(t, 'Moon');
  await t.press('Done'); await t.see('Picture Moon'); await t.press('Done');

  await t.as('nora', 'discover');
  await t.press('Nóra'); await t.see('Picture Owl'); await t.press('Picture');
  await tap(t, 'Moon. Áron has this one'); await t.see('Áron has this one'); await chosen(t, 'Owl');
  await t.press('Popcorn'); await chosen(t, 'Popcorn');
  await t.look('free');
  if (t.real) t.is([(await t.api('GET', '/me')).person.picture, (await t.api('GET', '/account/pictures')).taken.map((x) => x.picture)], ['popcorn', ['moon']], 'who has what');
};
