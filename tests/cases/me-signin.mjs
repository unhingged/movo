// Áron signs in on another computer: a mistake first, then the right password, and everything Áron asked for is there
export default async (t) => {
  await t.see('Use the name and password you have in movo.');
  await t.look('signin');
  await t.press('Use a Jellyfin account instead');
  await t.see('Use the name and password you have in Jellyfin.');
  await t.look('jellyfin');
  await t.press('Use a movo account instead');
  await t.type('Name or email', 'Áron'); await t.type('Password', 'wrong');
  t.refused(422); await t.press('Sign in');
  await t.see('This name and password don\'t match. Check both and try again.');
  await t.look('wrong');
  await t.type('Password', 'the right one');
  await t.press('Sign in');
  await t.see('Discover');
  await t.gone('Name or email');
  await t.go('mine');
  await t.see('Past Lives');
  if (!t.real) return;
  const { person } = await t.api('GET', '/me'), { devices } = await t.api('GET', '/account');
  t.is([person.name, person.role], ['Áron', 'member'], 'who is signed in');
  t.is(devices.filter((d) => d.here).length, 1, 'this browser among the devices');
};
