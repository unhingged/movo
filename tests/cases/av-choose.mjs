// Nóra has only the letter. Whatever Nóra presses is chosen at once, with a finger or the arrow keys, and the others see it
import { chosen, corner, tap } from './_faces.mjs';

export default async (t) => {
  t.is(await corner(t), 'N', 'the corner before');
  await t.press('Nóra');
  await t.see('Runs this server'); await t.see('Picture The letter N');
  await t.look('account');
  await t.press('Picture');
  await chosen(t, 'The letter N'); await t.see('Only the letter'); await t.see('N, on a colour of your own');
  await t.look('pictures');
  await t.press('Behind the curtain'); await chosen(t, 'Behind the curtain');
  await (await t.find('Cat')).focus();
  await t.page.keyboard.press('ArrowRight'); await t.page.keyboard.press('Enter'); await chosen(t, 'Owl');
  await t.page.keyboard.press('ArrowLeft'); await t.page.keyboard.press('Enter'); await chosen(t, 'Cat');
  await t.look('cat');
  // Done goes back to the account, where the choosing began
  await t.press('Done'); await t.see('Runs this server'); await t.see('Picture Cat');
  await t.look('chosen');
  await t.press('Done'); await t.gone('Runs this server');
  t.is(await corner(t), '', 'the corner after');
  if (t.real) t.is((await t.api('GET', '/me')).person.picture, 'cat', 'Nóra on the server');

  await t.as('aron', 'discover');
  await t.press('Áron'); await t.see('Picture The letter Á'); await t.press('Picture');
  await tap(t, 'Cat. Nóra has this one'); await t.see('Nóra has this one'); await chosen(t, 'The letter Á');
  if (t.real) t.is((await t.api('GET', '/account/pictures')).taken, [{ picture: 'cat', person: { id: 'nora', name: 'Nóra' } }], 'what is taken');
};
