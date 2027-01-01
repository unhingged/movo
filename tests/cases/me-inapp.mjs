// The page of an invite on a phone. It works without the app, and the app is only a line under it
import { invite, open } from './_people.mjs';

export const agent = 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1';

export default async (t) => {
  const made = t.real && await invite(t);
  if (made) await open(t, made.link);
  await t.see('Nóra invites you to movo');
  await t.see('Do you have the movo app?');
  await t.look('held');
  if (t.real) t.is(await t.page.getByRole('link', { name: 'Open in the app' }).getAttribute('href'), `movo://join?link=${encodeURIComponent(t.page.url())}`, 'what the app gets');
  await t.type('Your name', 'Dóra');
  await t.type('Choose a password', 'long enough');
  // Nothing here knows this kind of link, as on a phone without the app
  await t.press('Open in the app');
  await t.see("Nothing happened? Then the app isn't on this device. You can join right here.");
  await t.look('still');
  await t.press('Create account');
  await t.see('New in the library');
};
