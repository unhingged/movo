// The invite on an iPad: a name, a password, and a hello
export const phone = 'pad';
export default async (t) => {
  await t.see('Nóra invites you to movo');
  await t.press('Make my account');
  await t.see('Who are you?');
  await t.type('Name', 'Dani');
  await t.press('Continue');
  await t.see('This iPad keeps you signed in.');
  await t.type('Password', 'three small boats');
  await t.press('Make my account');
  await t.see('Hello, Dani');
  await t.press('Look around');
  await t.see('Not here yet');
};
