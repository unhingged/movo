import { finds, indexer } from './_indexers.mjs';

// A wrong key at a site that was added by its address, and then the right one
export default async (t) => {
  if (t.real) {
    await t.press('Add an indexer');
    await t.press("It isn't in the list");
    await t.press('By its address');
    await t.type('Address', 'https://api.nzbharbor.example');
    await t.type('API key', 'wrong-key-48213');
  }
  await t.look('form');
  await t.press('Test and add');
  await t.see('NZB Harbor refuses this key.');
  await t.look('refused');
  await t.type('API key', 'harbor-key-1a2b');
  await t.press('Test again');
  await t.see('NZB Harbor works and is added');
  await t.see('Movies by IMDb number, series by TheTVDB number, season and episode');
  await t.look('added');
  await t.press('Done');
  await t.see('NZB Harbor');
  await t.look('list');
  if (t.real) {
    const x = await indexer(t, 'NZB Harbor', 'harbor-key-1a2b');
    t.is([x.on, x.trouble, x.site.how], [true, null, 'newznab'], 'the indexer');
    await finds(t, 'NZB Harbor');
  }
};
