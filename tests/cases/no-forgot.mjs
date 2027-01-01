// Lili forgot the password: an email with a code, a wrong one, one that is too late, and the right one. Nobody learns who has an account
import { first, later, letters, stranger } from './_people.mjs';

export default async (t) => {
  const code = async () => (t.real ? (await letters(t))[0].text.match(/\b(\d{3}) ?(\d{3})\b/).slice(1).join('') : t.proto(() => Movo.stage.world.W.outbox[0].code)), wait = async () => { if (t.real) for (let i = 0; i < 40 && !(await letters(t))[0]?.text.includes('code'); i++) await t.page.waitForTimeout(100); };
  await first(t);
  await t.press('Forgot the password');
  await t.see('movo sends an email with a code. With it you choose a new one.');
  await t.look('who');
  await t.type('Name or email', 'Lili'); await t.press('Send the email');
  await t.see('If Lili has an account here with an email address, a message is on its way.');
  await t.look('code');
  await wait();
  await t.type('Code', '111111'); t.refused(422); await t.press('Continue');
  await t.see('This code isn\'t right. Compare the six digits with the ones you got.');
  await t.look('wrong');
  const old = await code();
  if (t.real) await later(t, 31); else await t.proto(() => { Movo.stage.world.W.now += 31 * 60e3; });
  await t.type('Code', old); t.refused(422); await t.press('Continue');
  await t.see('This code has run out. It works for 30 minutes. Send another one.');
  await t.press('Send another email');
  await t.see('If there is such an account, another email is on its way');
  if (t.real) for (let i = 0; i < 40 && await code() === old; i++) await t.page.waitForTimeout(100);
  const right = await code();
  await t.type('Code', `${right.slice(0, 3)} ${right.slice(3)}`); await t.press('Continue');
  await t.see('Choose a new password'); await t.see('For Lili\'s account. All other devices are signed out.');
  await t.look('new');
  await t.type('New password', 'a new choice'); await t.press('Save and sign in');
  await t.see('The new password is saved, and 1 device signed out');
  await t.see('Discover');
  if (!t.real) return;
  t.is((await t.api('GET', '/me')).person.name, 'Lili', 'who is signed in');
  t.is((await t.api('GET', '/account')).devices.length, 1, 'devices');
  t.is((await stranger(t, 'POST', '/password/code', { name: 'Lili', code: right })).refused, 'used', 'the code a second time');
  t.is(JSON.stringify(await stranger(t, 'POST', '/password/forgot', { name: 'Nobody here' })), JSON.stringify(await stranger(t, 'POST', '/password/forgot', { name: 'Lili' })), 'the answer for a name nobody has');
  t.is((await letters(t)).some((l) => l.subject === 'Your movo password was changed'), true, 'an email about the change');
};
