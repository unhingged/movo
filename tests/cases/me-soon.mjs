import { becomes } from './_indexers.mjs';

// A film that isn't out yet: every cover says when, asking means waiting, and it never looks as if it were here
export default async (t) => {
  await t.see('Coming soon');
  await t.see('In cinemas 14 January');
  await t.look('row');
  await t.press('Night Ferry');
  await t.see('Not out yet');
  await t.look('title');
  await t.press('Ask for it');
  await t.see('It comes out on 14 January 2027. movo gets it then and tells you.');
  await t.look('sheet');
  await t.press('Ask');
  await t.see('movo waits for Night Ferry');
  await t.look('asked');
  await t.go('discover');
  await t.see('In cinemas 14 January');
  await t.look('row again');

  // Time goes on, and nothing is fetched before the day
  if (t.real) {
    await t.time(1);
    await becomes(t, async () => { const l = await t.api('GET', '/requests'), r = [...l.waiting.lines, ...l.moving.lines].find((x) => x.titleName === 'Night Ferry'); return [r?.state, r?.holdUntil?.slice(0, 10)]; }, ['approved', '2027-01-14'], 'the request waits for the day');
    await t.time(2);
    const state = await (await t.page.request.get(`${t.at}/stage/state`)).json();
    t.is([...state.torrents, ...state.jobs].filter((x) => /Night.Ferry/i.test(x.name)).length, 0, 'downloads for it before the day');
  }
};
