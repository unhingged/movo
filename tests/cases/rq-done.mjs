// It is here already: a better copy in its place
export default async (t) => {
  await t.see('Ready to watch');
  await t.see('/media/Movies/Parasite (2019)');
  await t.look('ready');
  await t.press('4K with HDR, an exact copy of the disc');
  await t.see('What you\'d get instead');
  await t.look('instead');
  await t.press('Keep it');
  await t.press('4K with HDR, an exact copy of the disc');
  await t.press('Replace it with this');
  await t.see('movo wouldn\'t take this one by itself: Larger than your limit.');
  await t.look('question');
  await t.press('Take it');
  await t.see('Done. movo gets the 60 GB one.');
  await t.look('taken');
  await t.until('min left');
  await t.until('Ready to watch', 120);
  await t.look('replaced');
  if (t.real) {
    const files = (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json()).filter((f) => /Parasite \(2019\)\/.*\.mkv$/.test(f.path));
    t.is([files.length, files[0]?.size > 4e10], [1, true], 'one film, and it is the larger one');
  }
};
