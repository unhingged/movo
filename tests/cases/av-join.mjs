// Somebody joins in the browser and has a picture from the first minute, one that nobody here has. In the account they choose another
import { invite, open } from './_people.mjs';
import { chosen, corner, tap } from './_faces.mjs';

export default async (t) => {
  const made = t.real && await invite(t);
  if (made) await open(t, made.link);
  await t.see('Nóra invites you to movo');
  await t.type('Your name', 'Dóra'); await t.type('Choose a password', 'long enough');
  await t.press('Create account');
  await t.see('You\'re in, Dóra');
  t.is(await corner(t), '', 'the corner has a picture');
  const has = t.real ? (await t.api('GET', '/me')).person.picture : await t.proto(() => Movo.stage.world.W.people.at(-1).picture);
  t.is([typeof has, ['owl', 'popcorn'].includes(has)], ['string', false], 'one that nobody here has');
  await t.press('Dóra'); await t.see('Can ask and watch'); await t.gone('The letter D');
  await t.press('Picture');
  await tap(t, 'Owl. Nóra has this one'); await t.see('Nóra has this one');
  await tap(t, 'Popcorn. Áron has this one'); await t.see('Áron has this one');
  await t.press('Ice lolly'); await chosen(t, 'Ice lolly');
  await t.look('joined');
  await t.press('Done'); await t.see('Picture Ice lolly');
  if (t.real) t.is((await t.api('GET', '/me')).person.picture, 'lolly', 'Dóra on the server');
};
