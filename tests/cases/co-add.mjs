import { finds, indexer } from './_indexers.mjs';

// Press Add, pick a site and paste a key: a wrong one first, then one that works, and a search to see what it finds
export default async (t) => {
  await t.see('Internet Archive');
  await t.look('list');
  await t.press('Add an indexer');
  await t.see('600 sites');
  await t.look('sites');
  await t.type('Find a site', 'harb');
  await t.press('NZB Harbor');
  await t.see('Find your key at NZB Harbor');
  await t.see('movo keeps it on this server and sends it only to api.nzbharbor.example.');
  await t.look('harbor');
  await t.type('API key', 'wrong-key-48213');
  await t.press('Test and add');
  await t.see('NZB Harbor refuses this key.');
  await t.see('A new key replaces the old one, so an older copy stops working.');
  await t.look('refused');
  if (t.real) t.is(await indexer(t, 'NZB Harbor'), undefined, 'a site with a refused key');
  await t.type('API key', 'harbor-key-1a2b');
  await t.press('Test again');
  await t.see('NZB Harbor works and is added');
  await t.see('Check the key with a real search');
  await t.look('added');
  await t.press('Try a search');
  await t.see('Try NZB Harbor');
  await t.press('Arrival');
  await t.see('movo would take this one');
  await t.look('search');
  await t.press('Done');
  await t.gone('Try NZB Harbor');
  await t.see('NZB Harbor');
  await t.look('two');
  if (t.real) {
    const x = await indexer(t, 'NZB Harbor', 'harbor-key-1a2b');
    t.is([x.on, x.trouble, x.site.id, x.siteCap], [true, null, 'harbor', 1000], 'the indexer');
    await finds(t, 'NZB Harbor');
  }
};
