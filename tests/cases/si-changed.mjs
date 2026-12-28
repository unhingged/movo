import { finds, indexer } from './_indexers.mjs';

// A site changed its pages: the repair comes with the list of sites
export default async (t) => {
  await t.see('Low Tide changed its pages');
  await t.see('The list may have a repair already.');
  await t.look('list');
  await t.press('Look for a repair');
  await t.see('A repair comes with the list of sites, not with a new version of movo.');
  await t.look('sheet');
  await t.press('Report it');
  await t.see('The results come back, but without names and sizes');
  await t.see('This opens a public page at GitHub');
  await t.see('Everybody there can see which site you use.');
  await t.see("It doesn't hold your name, your sign-in there, or anything you searched for.");
  await t.look('report');
  await t.press('Done');
  await t.press('Look for a repair');
  await t.see('A repair comes with the list of sites, not with a new version of movo.');
  await t.press('Look for a repair');
  await t.see('Low Tide works');
  await t.see('Names, sizes and sharing are there again');
  await t.look('works');
  await t.press('Done');
  await t.gone('Low Tide changed its pages');
  await t.press('Get the newest list');
  await t.see('The list is up to date');
  await t.look('mended');
  if (t.real) {
    t.is((await indexer(t, 'Low Tide')).trouble, null, 'the trouble');
    await finds(t, 'Low Tide');
  }
};
