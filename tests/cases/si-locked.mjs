import { finds, indexer } from './_indexers.mjs';

// movo stopped by itself after three refused passwords, and goes on with a new one
export default async (t) => {
  await t.see('movo stopped signing in at Foghorn Nine');
  await t.see("so movo doesn't try again by itself.");
  await t.look('list');
  await t.press('Sign in again');
  await t.see('Check that you can sign in at Foghorn Nine');
  await t.look('sheet');
  await t.type('Password there', 'a-fresh-one');
  await t.press('Test and save');
  await t.see('Foghorn Nine works');
  await t.look('works');
  await t.press('Done');
  await t.gone('movo stopped signing in at Foghorn Nine');
  await t.look('mended');
  if (t.real) {
    const x = await indexer(t, 'Foghorn Nine', 'a-fresh-one');
    t.is([x.trouble, x.signedInAs], [null, 'nora_b'], 'the indexer');
    await finds(t, 'Foghorn Nine');
  }
};
