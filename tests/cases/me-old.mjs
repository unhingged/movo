// An invite that has run out says who to ask, and leads to signing in
import { invite, later, open, stranger } from './_people.mjs';

export default async (t) => {
  const made = t.real && await invite(t);
  if (made) { await later(t, 8 * 24 * 60); await open(t, made.link); }
  await t.see('This invite has run out');
  await t.see('An invite link works once, for seven days. Ask whoever sent it to you for a new one.');
  await t.look('old');
  if (made) t.is((await stranger(t, 'POST', '/invites/join', { secret: made.secret, jellyfin: false, name: 'Late', password: 'long enough', email: null })).refused, 'invite', 'joining anyway');
  await t.press('Sign in instead');
  await t.see('Use the name and password you have in movo.');
  await t.look('signin');
};
