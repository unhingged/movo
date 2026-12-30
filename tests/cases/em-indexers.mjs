import { kept, moving, nothing } from './_empty.mjs';

// The first indexer: the room stands still while a window covers it, and the list takes its place
export default async (t) => {
  await nothing(t, 'room', 'No indexers yet');
  await t.look('empty');
  await kept(t);
  await t.press('Add an indexer');
  await t.see('600 sites');
  t.is(await moving(t), 'paused', 'the room under a window');
  await t.press('Cancel');
  await t.gone('600 sites');
  t.is(await moving(t), 'running', 'the room after it');
  await t.press('Add an indexer');
  await t.type('Find a site', 'harb');
  await t.press('NZB Harbor');
  await t.type('API key', 'harbor-key-1a2b');
  await t.press('Test and add');
  await t.see('NZB Harbor works and is added');
  await t.press('Done');
  await t.gone('No indexers yet');
  await t.see('NZB Harbor');
  await t.look('first');
};
