// Somebody new on the phone: after the password comes the picture. There is one already, so Continue is enough, and there are more
import { chosen, tap } from './_faces.mjs';

export const phone = true;
export default async (t) => {
  await t.see('Nóra invites you to movo');
  await t.press('Make my account');
  await t.type('Name', 'Dani'); await t.press('Continue');
  await t.type('Password', 'three small boats'); await t.press('Make my account');
  await t.see('movo gave you one that nobody here has.');
  const has = () => t.proto(() => Movo.stage.world.W.people.at(-1).picture), given = await has();
  t.is([typeof given, ['owl', 'popcorn'].includes(given)], ['string', false], 'one that nobody here has');
  await t.press('Only the letter'); await t.see('The letter D'); t.is(await has(), null, 'the letter');
  await t.press('See all of them');
  await tap(t, 'Popcorn. Áron has this one'); await t.see('Áron has this one');
  await t.press('Film reel'); await chosen(t, 'Film reel');
  await t.press('Done'); await t.see('Your picture'); await t.see('Film reel');
  await t.press('Continue');
  await t.see('Hello, Dani'); t.is(await has(), 'reel', 'the chosen one');
  await t.press('Look around'); await t.see('Not here yet');
};
