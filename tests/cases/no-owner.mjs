// The owner forgot the password. Whoever sits at the server makes a link in movo's own menu, and it works once
import { desktop } from '../../install/desktop/test/case.mjs';
import { open, stranger } from './_people.mjs';

export default async (t) => {
  if (t.real) await desktop(t, true, { face: 'menu', setupDone: true });
  await t.see('New password for the owner');
  await t.look('menu');
  await t.press('New password for the owner');
  let key;
  if (t.real) {
    // The menu's button runs "movo new-password owner" and opens its link. install/desktop/test/real.mjs tests that with the real program, so here the stage runs the same thing
    t.is(await t.page.evaluate(() => window.asked.at(-1)), 'owner', 'what the menu asks its program for');
    key = await (await t.page.request.post(`${t.at}/stage/owner`)).json();
    await open(t, key.link);
  }
  await t.see('Choose a new password'); await t.see('For Nóra\'s account. All other devices are signed out.');
  await t.look('new');
  await t.type('New password', 'an invented phrase'); await t.press('Save and sign in');
  // The stage is signed in as Nóra too
  await t.see(`The password is changed, and ${t.real ? 3 : 2} devices signed out`);
  await t.see('Overview');
  if (!t.real) return;
  t.is((await t.api('GET', '/me')).person.role, 'owner', 'who is signed in');
  t.is((await t.api('GET', '/account')).devices.length, 1, 'devices');
  t.is((await stranger(t, 'POST', '/password', { secret: new URL(key.link).hash.slice(1), password: 'another good one' })).refused, 'link', 'the link a second time');
};
