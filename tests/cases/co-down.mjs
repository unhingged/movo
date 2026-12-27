import { finds, indexer } from './_indexers.mjs';

// Northlight refuses its old key: paste a new one and test it
export default async (t) => {
  await t.see('Northlight refuses the key');
  await t.see('Copy the current one from your profile page there.');
  await t.see('Your other 2 indexers keep working.');
  await t.look('list');
  await t.press('Paste a new key');
  await t.see('Find your key at Northlight');
  await t.look('sheet');
  await t.type('API key', 'wrong-key-again');
  await t.press('Test and save');
  await t.see('Northlight refuses this key.');
  await t.look('refused');
  await t.type('API key', 'north-key-3c4d');
  await t.press('Test and save');
  await t.see('Northlight works');
  await t.see('movo asks it again from now on.');
  await t.look('works');
  await t.press('Done');
  await t.gone('Northlight refuses the key');
  await t.look('mended');
  if (t.real) {
    t.is((await indexer(t, 'Northlight', 'north-key-3c4d')).trouble, null, 'the trouble');
    await finds(t, 'Northlight');
  }
};
