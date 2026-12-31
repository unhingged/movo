// What the tests of the indexers share. Some use cases of the prototype begin with an open sheet: in the real app somebody presses the way there
export const pick = async (t, site) => {
  if (!t.real) return;
  await t.press('Add an indexer');
  await t.type('Find a site', site);
  await t.press(site);
};
export const other = async (t, way) => {
  if (!t.real) return;
  await t.press('Add an indexer');
  await t.press("It isn't in the list");
  await t.press(way);
};
/** One indexer as the server has it. No answer may hold what somebody typed in secret. */
export const indexer = async (t, name, ...secrets) => {
  const all = await t.api('GET', '/indexers'), text = JSON.stringify(all);
  for (const s of secrets) t.is(text.includes(s), false, 'a secret in an answer');
  return all.find((x) => x.name === name);
};
/** A page shows a change at once, and the server has it a moment later. */
export const becomes = async (t, read, wanted, what) => {
  let got;
  for (let i = 0; i < 25; i++) {
    got = await read();
    if (JSON.stringify(got) === JSON.stringify(wanted)) return;
    await t.page.waitForTimeout(200);
  }
  t.is(got, wanted, what);
};
/** Holds every answer to a change back while `act` goes on, so that the next press comes before the first answer. */
export const held = async (t, act) => {
  if (!t.real) return act();
  let free;
  const open = [], wait = new Promise((done) => { free = done; }), at = '**/api/**', hold = (route) => {
    if (route.request().method() === 'GET') return route.fallback();
    const one = route.fetch().then(async (response) => { await wait; await route.fulfill({ response }); });
    open.push(one); return one;
  };
  await t.page.route(at, hold);
  try { await act(); } finally {
    // On a slow computer an answer can still be on its way. Nobody may stop listening before it is there
    free(); await Promise.allSettled(open); await t.page.unroute(at, hold);
  }
};
/** Asks the site for real, through the server. */
export const finds = async (t, name, titleId = 'm-329865') => {
  const { id } = await indexer(t, name), r = await t.api('POST', '/search/try', { titleId, qualityId: null, season: null, indexerId: id, offers: null });
  t.is(r.asked.map((x) => [x.name, x.problem, x.results > 0]), [[name, null, true]], `a search at ${name}`);
};
