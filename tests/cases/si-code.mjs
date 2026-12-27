import { indexer } from './_indexers.mjs';

// nCore ended the session: only a new code is needed
export default async (t) => {
  await t.see('nCore signed movo out');
  await t.see('A code works only once, so movo never keeps one.');
  await t.look('list');
  await t.press('Type a new code');
  await t.see('Give it the code');
  await t.look('sheet');
  await t.type('Code', '000000');
  await t.press('Test and save');
  await t.see("This code doesn't work any more.");
  await t.look('late');
  await t.type('Code', '654321');
  await t.press('Test and save');
  await t.see('nCore works');
  await t.look('works');
  await t.press('Done');
  await t.gone('nCore signed movo out');
  await t.look('mended');
  if (t.real) t.is((await indexer(t, 'nCore', '654321')).trouble, null, 'the trouble');
};
