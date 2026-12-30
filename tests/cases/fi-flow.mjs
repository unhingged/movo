import { files, fresh, paths } from './_files.mjs';

// One file from the folder it downloads to into the one for complete downloads and into the library, where it's the same file under a second name
export default async (t) => {
  await t.see('Blade Runner 2049');
  await t.see('On its way');
  await t.see('/media/Movies');
  await t.look('downloading');
  await t.go('activity');
  await t.see('Blade Runner 2049');
  await t.see('Filed lately');
  await t.look('list');
  const all = async () => [await files(t, '/ssd'), await files(t, '/media/downloads'), await files(t, '/media/Movies')], before = t.real && await all(), name = /Blade.Runner.2049/i;
  if (t.real) t.is(before[2].filter((f) => name.test(f.path)), [], 'nothing in the library before it is complete');
  await t.go('request', { id: 'r3' });
  await t.until('Ready to watch');
  await t.look('ready');
  if (t.real) {
    const [half, done, here] = (await all()).map((l, i) => fresh(l, i ? before[i] : [], name));
    t.is([half.length, done.length, here.length], [0, 1, 1], 'where the film is');
    t.is(here[0].path.startsWith('/media/Movies/Blade Runner 2049 (2017)/Blade Runner 2049 (2017)'), true, 'its name in the library');
    t.is([here[0].size, here[0].id], [done[0].size, done[0].id], 'one file with two names');
    t.is((await paths(t, '/media')).filter((p) => /movo-/.test(p)), [], 'test and part files');
  }
  await t.go('activity');
  await t.see('Filed lately');
  await t.see('/media/Movies/Blade Runner 2049 (2017)');
  await t.look('filed');
};
