// Everything that was found, what movo refused, and another one in its place
export default async (t) => {
  await t.see('Get another one instead');
  await t.look('page');
  await t.press('All 7');
  await t.see('Releases of Blade Runner 2049');
  await t.see('Chosen');
  await t.see('58 GB is over the limit');
  await t.see('720p isn\'t in "Good on a TV"');
  await t.look('releases');
  // One it refused is only taken after a question
  await t.press('Take this', { inside: 'Blade.Runner.2049.2017.2160p.Remux.HDR.HEVC-VAULT' });
  await t.see('Take it anyway?');
  await t.look('question');
  await t.press('Cancel');
  await t.press('Take this', { inside: 'Blade.Runner.2049.2017.2160p.WEB-DL.HDR.x265-NORTH' });
  await t.gone('Releases of Blade Runner 2049');
  await t.see('Taking the 4K one');
  await t.look('taken');
  if (t.real) {
    const r = (await t.api('GET', '/requests/r3')).request;
    t.is(/2160p.WEB-DL.HDR.x265-NORTH/.test(r.release?.name), true, 'the release of the request');
  }
  await t.until('Ready to watch', 90);
  if (t.real) {
    const files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json();
    t.is(files.filter((f) => /Blade Runner 2049 \(2017\)\/.*\.mkv$/.test(f.path)).length, 1, 'films in the folder');
  }
};
