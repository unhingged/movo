// Somebody signs in on a new iPad: it looks for movo, takes a wrong password first, and ends on Home
export const phone = 'pad';
export default async (t) => {
  await t.see('Movies and series, asked for at home');
  await t.press('I have an account');
  await t.see('Found it'); await t.see('At 192.168.1.20:6686');
  await t.press('movo');
  await t.see('Use the name and password you have in movo.');
  await t.type('Name or email', 'Áron'); await t.type('Password', 'wrong');
  await t.press('Sign in');
  await t.see('This name and password don\'t match. Check both and try again.');
  await t.type('Password', 'the right one');
  await t.press('Sign in');
  await t.see('Carry on watching');
  await t.gone('Name or email');
};
