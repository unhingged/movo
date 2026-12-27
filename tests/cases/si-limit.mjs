import { becomes, indexer } from './_indexers.mjs';

// Nothing has to be done: see until when, and how to make the searches last longer
export default async (t) => {
  await t.see('Starts again tonight at 23:10, movo asks the others');
  await t.see('Limit reached');
  await t.look('list');
  await t.press('NZB Harbor');
  await t.see('NZB Harbor has no searches left today');
  await t.see('1,000 were allowed and all are used. movo asks it again tonight at 23:10, and the others until then.');
  await t.see('1,000 of 1,000 used');
  await t.look('page');
  await t.press('Ask it only when the others find nothing');
  await t.see('movo asks NZB Harbor last from now on');
  if (t.real) await becomes(t, async () => (await indexer(t, 'NZB Harbor')).when, 'last', 'when it is asked');
  await t.press('Undo');
  await t.see('Ask it only when the others find nothing');
  if (t.real) await becomes(t, async () => (await indexer(t, 'NZB Harbor')).when, 'normal', 'when it is asked');
  await t.press('Ask it only when the others find nothing');
  await t.gone('Ask it only when the others find nothing');
  await t.see('movo asks NZB Harbor last from now on');
  await t.look('last');
  await t.go('indexers');
  await t.press('Try a search');
  await t.press('Arrival');
  await t.see('Not asked: NZB Harbor (no searches left today).');
  await t.look('search');
  if (t.real) t.is((await indexer(t, 'NZB Harbor')).askedToday, 1000, 'the searches of today');
};
