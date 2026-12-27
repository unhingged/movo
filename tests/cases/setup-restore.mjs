// A new server gets everything back from a backup. The newest comes from a newer movo, so this one updates itself first
export default async (t) => {
  await t.press('Restore a backup');
  await t.see('Choose the one to go back to.');
  await t.see('Made today on another computer'); await t.see('Made yesterday'); await t.see('movo 0.2.0');
  await t.look('list');
  await t.press('Made today on another computer');
  await t.see('This backup needs movo 0.2.0');
  await t.see("This is 0.1.0, and an older movo can't read what a newer one saved. Update first. The backup isn't touched.");
  await t.look('too new');
  await t.press('Update to 0.2.0');
  await t.see('Updating movo to 0.2.0'); await t.see('Then it can read the backup.');
  await t.look('updating');
  await t.see('movo is now 0.2.0', 20000);
  await t.gone('This backup needs movo');
  if (t.real) {
    // Made on another computer, so this one can't open it by itself. The prototype doesn't say how that works
    await t.type("The owner's password", 'not this one'); t.refused(422); await t.press('Restore');
    await t.see("This password doesn't open it", 12000);
    await t.type("The owner's password", "nora's password");
  }
  await t.press('Restore');
  await t.see('Restoring'); await t.see('Keep this page open. It takes less than a minute.');
  await t.look('restoring');
  await t.see('Everything is back', 30000);
  await t.see('4 people and 3 indexers. Your folders were found where they were.');
  await t.look('back');
  await t.press('Sign in');
  if (!t.real) return;
  await t.see('Name'); await t.type('Name', 'Lili'); await t.type('Password', 'whatever'); await t.press('Sign in');
  await t.see('Discover');
  t.is((await t.api('GET', '/me')).person.name, 'Lili', 'who is signed in');
  await t.as('nora', 'people');
  t.is((await t.api('GET', '/people')).length, 4, 'people'); const asked = await t.api('GET', '/requests'); t.is(asked.waiting.count + asked.moving.count + asked.ready.count, 4, 'requests');
  t.is((await t.api('GET', '/server')).version, '0.2.0', 'the version');
};
