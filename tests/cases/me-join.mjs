// Somebody opens an invite, sees what the page asks for, and is in. The link works once
import { invite, open, stranger } from './_people.mjs';

export default async (t) => {
  const made = t.real && await invite(t);
  if (made) await open(t, made.link);
  await t.see('Nóra invites you to movo');
  await t.see('Find a movie or a series, ask for it, and hear when it\'s ready to watch.');
  await t.look('join');
  await t.gone('Open in the app');
  await t.press('Use a Jellyfin account instead');
  await t.see('Jellyfin checks it. movo doesn\'t keep it.');
  await t.look('jellyfin');
  await t.press('Make a movo account instead');
  await t.type('Your name', 'Áron');
  await t.see('Somebody here already has this name. Choose another one.');
  await t.type('Your name', 'Dóra');
  await t.see('The household sees it on your requests.');
  await t.type('Choose a password', 'short');
  await t.see('At least 8 characters, 3 more to go.');
  await t.type('Email, if you like', 'lili@example.com');
  await t.see('Somebody here already uses this address.');
  await t.type('Email, if you like', 'dora@example.com');
  await t.type('Choose a password', 'long enough');
  await t.press('Show the password');
  await t.look('ready');
  await t.press('Create account');
  await t.see('New in the library');
  if (!t.real) return;
  const { person } = await t.api('GET', '/me'), { person: mine, hasPassword } = await t.api('GET', '/account');
  t.is([person.name, person.role, mine.email, mine.limit, hasPassword], ['Dóra', 'member', 'dora@example.com', { count: 5, per: 'week' }, true], 'the new account');
  t.is((await stranger(t, 'POST', '/invites/join', { secret: made.secret, jellyfin: false, name: 'Late', password: 'long enough', email: null })).refused, 'invite', 'the link a second time');
};
