import { indexer } from './_indexers.mjs';

// The list of sites was never read: what comes with movo works, and so does the button that gets it
export default async (t) => {
  if (t.real) await t.press('Add an indexer');
  await t.see("The list of sites isn't here yet");
  await t.see("The list of sites doesn't answer. The sites that come with movo work without it, and movo tries again in a few minutes.");
  await t.see('2 sites so far');
  await t.see('nCore');
  await t.gone('Prowlarr');
  await t.look('nothing yet');
  await t.press("It isn't in the list");
  await t.see('By its address');
  await t.press('Back');
  await t.press('Get it now');
  await t.see('600 sites');
  await t.see("List of 27 December. It comes from the public site files of the Prowlarr project.");
  await t.gone("The list of sites isn't here yet");
  await t.look('here');
  await t.press('Cancel');
  await t.see('Get the newest list');
  await t.look('page');
  if (t.real) {
    const { sites, list } = await t.api('GET', '/sites');
    t.is([sites.filter((s) => !s.nameOnly).length, !!list.at, list.problem], [600, true, null], 'the list');
    t.is((await indexer(t, 'Internet Archive')).trouble, null, 'what was there before');
  }
};
