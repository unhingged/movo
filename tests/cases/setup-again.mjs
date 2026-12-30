// After the first time, the setup page only offers to sign in, and nobody can make a second owner
import { stranger } from './_people.mjs';

export default async (t) => {
  await t.see('movo is already set up');
  await t.see('This page only works once. Sign in to use movo, or to change its settings as the owner.');
  await t.look('again');
  if (t.real) t.is((await stranger(t, 'POST', '/setup/owner', { name: 'Second', password: 'another good one', email: null, serverName: 'Home', code: null })).refused, 'taken', 'a second owner');
  await t.press('Sign in');
  await t.see('Use the name and password you have in movo.');
  await t.look('signin');
};
