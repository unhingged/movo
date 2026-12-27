// Say yes, and watch it come all the way
export default async (t) => {
  await t.see('Needs you');
  await t.see('Áron, 6 min ago. Movie, 2023');
  await t.see('2 files movo isn\'t sure about');
  await t.see('Everything answers');
  await t.look('overview');
  await t.press('Approve Past Lives');
  await t.see('Approved. Áron will hear about it.');
  await t.look('approved');
  await t.until('Downloading,');
  await t.go('request', { id: 'r1' });
  await t.until('Ready to watch', 90);
  await t.see('4K with HDR');
  // The prototype is here sooner, and its message with Undo stays on the screen for everybody
  await t.gone('Undo', 9000);
  await t.look('ready');
  await t.go('requests');
  await t.see('Finished');
  await t.look('requests');
  await t.as('aron', 'mine');
  await t.see('Past Lives');
  await t.see('Ready to watch');
  await t.look('aron');
  if (t.real) {
    const files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json(), state = await (await t.page.request.get(`${t.at}/stage/state`)).json();
    t.is(files.some((f) => /Past Lives \(2023\)\/.*\.mkv$/.test(f.path) && f.size > 1e9), true, 'the film is in the folder');
    t.is([...state.torrents, ...state.jobs].filter((x) => /Past.Lives/i.test(x.name)).length, 1, 'downloads for it');
    const l = await t.api('GET', '/requests');
    t.is(l.ready.lines.find((x) => x.titleName === 'Past Lives')?.state, 'ready', 'the request');
  }
};
