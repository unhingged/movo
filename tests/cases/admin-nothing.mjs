// Nothing fits: see why, look again, and take a small one after all
export default async (t) => {
  await t.see('Nothing good enough yet');
  await t.see('None of the 7 found fits "Good on a TV".');
  await t.see('7 releases found, and none of them fits. This would get one:');
  await t.look('nothing');
  await t.press('All 7');
  await t.see('Releases of Aftersun');
  await t.look('releases');
  await t.press('Done');
  await t.press('Allow a small file, 3.7 GB');
  await t.see('The filled part is what this takes.');
  await t.look('small');
  await t.press('Get this one now');
  await t.see('Done. movo gets the 3.7 GB one.');
  await t.look('taken');
  await t.until('Ready to watch', 90);
  await t.look('ready');
  if (t.real) {
    const r = (await t.api('GET', '/requests/r5')).request, files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json();
    t.is([r.state, r.release?.facts.resolution], ['ready', 720], 'the request');
    t.is(files.some((f) => /Aftersun \(2022\)\/.*\.mkv$/.test(f.path)), true, 'the film is in the folder');
  }
};
