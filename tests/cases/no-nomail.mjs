// There is no email: the page says who can help, Nóra makes a link for Lili, and its code works once
import { first, stranger } from './_people.mjs';

export default async (t) => {
  await first(t);
  await t.press('Forgot the password');
  await t.see('movo can\'t send email here, so somebody gives you a link. With it you choose a new password.');
  await t.see('Ask whoever runs movo'); await t.see('They can make a link for you, in movo\'s settings'); await t.gone('Nóra');
  await t.look('ask');
  await t.press('I have a code');
  await t.see('It has six digits. You got it from whoever runs movo, or in an email.');
  await t.look('code');

  await t.as('nora', 'settings-alerts');
  await t.press('Somebody forgot their password');
  await t.see('Whoever has the link can choose the password, so give it only to them.'); await t.see('Signs in with Jellyfin, so it\'s changed there');
  await t.look('make');
  await t.press('Lili'); await t.press('Make a link');
  await t.see('For Lili.'); await t.see('It works once, for 30 minutes.');
  await t.look('made');
  const code = t.real ? (await t.words()).match(/\b\d{6}\b/)[0] : await t.proto(() => Movo.stage.screens.find((s) => s.kind === 'web').v.sheet.p.code);
  await t.press('Done');

  await t.as(t.real ? 'nobody' : null, 'signin');
  await t.press('Forgot the password'); await t.press('I have a code');
  await t.type('Code', code); await t.press('Continue');
  await t.see('For Lili\'s account. All other devices are signed out.');
  await t.type('New password', 'a new choice'); await t.press('Save and sign in');
  await t.see('The new password is saved, and 1 device signed out');
  if (!t.real) return;
  t.is((await t.api('GET', '/me')).person.name, 'Lili', 'who is signed in');
  t.is((await stranger(t, 'POST', '/password/code', { name: null, code })).refused, 'used', 'the code a second time');
};
