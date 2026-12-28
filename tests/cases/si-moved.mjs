import { finds, indexer } from './_indexers.mjs';

// The list knows a new address: see it, test it, and only then the sign-in goes there
export default async (t) => {
  await t.see('Kinotár has a new address');
  await t.see("movo doesn't send your sign-in to a new address without asking.");
  await t.look('list');
  if (t.real) t.is((await indexer(t, 'Kinotár')).address, 'https://kinotar.example', 'the address before');
  await t.press('See the new address');
  await t.see('Until now');
  await t.see('kinotar.example.com');
  await t.see('The new address comes from the list of sites, which other people keep.');
  await t.see("movo hasn't sent your sign-in there yet.");
  await t.see('movo tests it first, with the sign-in it already has.');
  await t.look('sheet');
  await t.press('Test and use it');
  await t.see('Kinotár works');
  await t.look('works');
  await t.press('Done');
  await t.gone('has a new address');
  await t.look('mended');
  if (t.real) {
    const x = await indexer(t, 'Kinotár');
    t.is([x.address, x.trouble], ['https://kinotar.example.com', null], 'the address after');
    await finds(t, 'Kinotár');
  }
};
