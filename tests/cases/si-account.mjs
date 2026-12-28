import { indexer, other } from './_indexers.mjs';

// A site with a program that movo knows: what runs there, one that has a key, one nobody can read, one that wants a real browser, and then signing in
const at = async (t, address) => { await t.type('Address', address); await t.press('Look at this site'); };

export default async (t) => {
  // Somebody took the door with the key, and this site has none
  await other(t, 'With your account there');
  await t.press('Back');
  await t.press('By its address');
  await t.type('Address', 'https://quay.example');
  await t.type('API key', 'some-key-0123456789');
  await t.press('Test and add');
  await t.see('Quay has no key for apps.');
  await t.look('no-key');
  await t.press('Use name and password');
  await t.see('quay.example. It runs NexusPHP');
  await t.press('Back');
  await t.press('With your account there');
  await t.see('Many torrent sites run the same few programs.');
  if (t.real) t.refused(422);
  await at(t, 'https://other.example');
  await t.see("movo can't read this one by itself.");
  await t.see('Gazelle, NexusPHP, TBDev, XBTIT or UNIT3D');
  await t.look('unknown');
  if (t.real) t.refused(422);
  await at(t, 'https://shield.example');
  await t.see('wants to see a real browser');
  await t.look('shield');
  await t.choose('It runs', 'NexusPHP');
  await t.press('Look at this site');
  await t.see('There are two ways to try. Neither is certain');
  await t.look('visit');
  await t.press('Change');
  await at(t, 'https://unit3d.example');
  await t.see('It runs UNIT3D');
  await t.see("It has a key for apps, so movo doesn't need your password.");
  await t.look('key');
  await t.press('Back');
  await t.press('With your account there');
  await at(t, 'https://quay.example/login.php');
  await t.see('quay.example. It runs NexusPHP');
  await t.look('form');
  await t.type('Name there', 'nora_b');
  await t.type('Password there', 'a-wrong-one');
  await t.press('Test and add');
  await t.see('Quay refuses this name and password.');
  await t.look('refused');
  await t.type('Password there', 'the-right-one');
  await t.press('Test again');
  await t.see('Quay works and is added');
  await t.look('added');
  await t.press('Done');
  await t.see('Quay');
  if (t.real) {
    const x = await indexer(t, 'Quay', 'the-right-one', 'a-wrong-one');
    t.is([x.on, x.trouble, x.signedInAs, x.site.how], [true, null, 'nora_b', 'builtIn'], 'the indexer');
  }
};
