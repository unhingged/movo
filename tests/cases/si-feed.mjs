import { becomes, indexer, other } from './_indexers.mjs';

// A page that isn't a feed, and then the feed
export default async (t) => {
  await other(t, 'An RSS feed');
  await t.type('Address of the feed', 'https://patient.example/news.html');
  await t.press('Test and add');
  await t.see('This is a page, not a feed.');
  await t.look('page');
  await t.type('Address of the feed', 'https://patient.example/rss?key=4f1c9a');
  await t.press('Test again');
  await t.see('Patient Reel feed works and is added');
  await t.see('movo reads it every 15 minutes from now on.');
  await t.see('50 entries');
  await t.look('added');
  await t.press('Done');
  await t.see('New things only, read every 15 minutes');
  await t.press('Patient Reel feed');
  await t.see('Through the address of the feed');
  await t.look('indexer');
  await t.choose('How often movo reads it', 'Every hour');
  if (t.real) {
    await becomes(t, async () => {
      const x = await indexer(t, 'Patient Reel feed', '4f1c9a');
      return [x.on, x.trouble, x.site.how, x.everyMinutes];
    }, [true, null, 'feed', 60], 'the feed');
  }
};
