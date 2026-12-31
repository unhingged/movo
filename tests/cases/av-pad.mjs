// The iPad has the browser's account, so it has the same sheet
import { chosen, corner, tap } from './_faces.mjs';

export const phone = 'pad';
export default async (t) => {
  t.is(await corner(t), '', 'the corner has a picture');
  await t.press('Áron'); await t.see('Picture Popcorn');
  await t.press('Picture'); await chosen(t, 'Popcorn');
  await tap(t, 'Owl. Nóra has this one'); await t.see('Nóra has this one');
  await t.press('Mug'); await chosen(t, 'Mug');
  await t.press('Done'); await t.see('Picture Mug');
  await t.press('Picture'); await t.press('Only the letter'); await t.press('Done'); await t.see('Picture The letter Á');
  await t.press('Done'); t.is(await corner(t), 'Á', 'the corner');
};
