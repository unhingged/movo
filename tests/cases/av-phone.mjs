// The same on the phone: from the large face in the account, in a sheet
import { first } from './_people.mjs';
import { chosen, tap } from './_faces.mjs';

export const phone = true;
export default async (t) => {
  await first(t);
  await t.see('Picture The letter Á');
  await t.press('Change your picture. Now: The letter Á'); await chosen(t, 'The letter Á');
  await tap(t, 'Owl. Nóra has this one'); await t.see('Nóra has this one'); await chosen(t, 'The letter Á');
  await t.press('Ghost'); await chosen(t, 'Ghost');
  await t.press('Done'); await t.see('Picture Ghost');
  await t.press('Picture'); await t.press('Only the letter'); await chosen(t, 'The letter Á');
  await t.press('Sofa'); await t.press('Done'); await t.see('Picture Sofa');
  // Whoever runs movo sees it in the list of people, and has nothing there to change it
  await t.as('nora', 'people');
  await t.see('Áron');
  t.is(await t.proto(() => document.querySelectorAll('.slot .mv.phone .ph-content .row .face.pic').length), 2, 'pictures in the list');
  await t.press('Áron'); await t.gone('Picture');
};
