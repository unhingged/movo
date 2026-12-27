// A movie: quality, sound and start, a yes for tonight, and starting after all
export default async (t) => {
  await t.see('For movie night on Friday, if it works out.');
  await t.look('asked');
  await t.press('Best there is');
  await t.see('54 GB');
  await t.look('best');
  await t.press('Hungarian');
  await t.see('nothing fits');
  await t.press('Tonight');
  await t.look('tonight');
  await t.press('Approve for tonight');
  await t.see('Starts tonight at 1:00');
  await t.see('Approved. Áron will hear about it.');
  await t.look('waits');
  if (t.real) {
    const r = (await t.api('GET', '/requests/r1')).request, state = await (await t.page.request.get(`${t.at}/stage/state`)).json();
    t.is([r.qualityId, !!r.holdUntil], ['best', true], 'the request');
    t.is([...state.torrents, ...state.jobs].some((x) => /Past.Lives/i.test(x.name)), false, 'it started already');
  }
  await t.press('Start now');
  await t.gone('Starts tonight at 1:00');
  await t.until('min left');
  await t.look('started');
};
