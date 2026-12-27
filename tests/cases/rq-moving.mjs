// It is on its way: another release in its place, and the end of it
export default async (t) => {
  await t.see('About 2 min left, 3.0 GB of 7.2 GB');
  await t.look('moving');
  await t.press('4K with HDR, from a streaming service');
  await t.see('Switch to this one');
  await t.look('other');
  await t.press('Keep it');
  await t.see('Cancel request');
  await t.press('4K with HDR, from a streaming service');
  await t.press('Switch to this one');
  await t.see('Done. movo gets the 15 GB one.');
  await t.look('switched');
  await t.press('What happened');
  await t.see('Picked by hand: Blade.Runner.2049.2017.2160p.WEB-DL.HDR.x265-NORTH');
  await t.until('min left');
  // The rest is about cancelling, so the message from before is gone first
  await t.gone('Undo', 9000);
  if (t.real) {
    const state = await (await t.page.request.get(`${t.at}/stage/state`)).json();
    t.is([...state.torrents, ...state.jobs].filter((x) => /Blade.Runner|Blad/i.test(x.name)).length, 1, 'downloads for it');
  }
  await t.press('Cancel request');
  await t.see('movo stops looking for it and removes the unfinished download.');
  await t.look('question');
  await t.press('Cancel request');
  await t.see('Blade Runner 2049 cancelled');
  await t.look('cancelled');
  if (t.real) t.is((await t.api('GET', '/requests')).moving.lines.length, 0, 'what is on its way');
};
