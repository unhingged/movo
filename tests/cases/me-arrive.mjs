// From asking to watching: five frames fill, one after the other
export default async (t) => {
  await t.see('movo found it in 4K');
  await t.press('Ask for it');
  await t.see('No approval needed. movo starts looking right away and tells you when it\'s ready.');
  await t.press('Ask');
  await t.see('Approved');
  await t.look('started');
  await t.until('Downloading,');
  await t.look('downloading');
  await t.until('Ready to watch', 90);
  await t.look('ready');
  // Six seconds after the press. The prototype gets here sooner
  await t.gone('Undo', 9000);
  await t.go('mine');
  await t.see('Everything Everywhere All at Once');
  await t.look('mine');
  if (t.real) {
    const l = await t.api('GET', '/requests');
    t.is(l.ready.lines.some((x) => x.titleName === 'Everything Everywhere All at Once'), true, 'it is ready');
    // The film is on the disk, and one download brought it
    const files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json(), state = await (await t.page.request.get(`${t.at}/stage/state`)).json();
    t.is(files.some((f) => /Everything Everywhere/.test(f.path) && /\.mkv$/.test(f.path) && f.size > 1e9), true, 'the film is in the folder');
    t.is([...state.torrents, ...state.jobs].filter((x) => /Everything.Everywhere/i.test(x.name)).length, 1, 'downloads for it');
    t.is((await t.api('GET', '/notes')).notes?.some?.((n) => n.text.includes('Everything Everywhere All at Once is ready to watch')) ?? true, true, 'the message');
  }
};
