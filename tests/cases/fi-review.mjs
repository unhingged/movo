import { files, paths } from './_files.mjs';

// Three downloads movo isn't sure about: a folder that follows a tag, a rule somebody chooses, and one press for the rest
export default async (t) => {
  await t.see('3 downloads to check');
  await t.look('overview');
  await t.press('Check');
  await t.see('Is this right?');
  await t.see('It goes to');
  await t.look('first');
  const film = (l, name) => l.filter((f) => name.test(f.path) && /\.mkv$/.test(f.path));
  await t.press('Dune');
  await t.see('For Áron');
  await t.look('dune');
  await t.press('Kids');
  await t.see('/media/Kids/Dune (2021)');
  await t.look('kids');
  await t.press('Kids');
  await t.see('/media/Movies/Dune (2021)');
  await t.press('Looks right');
  await t.see('Dune is in the library', 15000);
  await t.press('Coco');
  await t.see('Which rule fits better?');
  await t.look('coco');
  await t.press('Animation', { inside: 'Which rule fits better?' });
  await t.see('/media/Animation/Coco (2017)');
  await t.press('Looks right');
  await t.see('Coco is in the library', 15000);
  await t.see('For Lili');
  await t.look('shogun');
  await t.press('Show all');
  await t.press('Show fewer');
  await t.press('Looks right');
  await t.see('Shōgun is in the library', 15000);
  await t.see('Nothing to check');
  await t.look('none');
  if (t.real) {
    const done = await files(t, '/media/downloads'), same = (where, name) => film(where, name).map((f) => film(done, name).some((d) => d.id === f.id && d.size === f.size));
    t.is(same(await files(t, '/media/Movies/Dune (2021)'), /Dune/), [true], 'Dune is the same file as the download');
    t.is(same(await files(t, '/media/Animation/Coco (2017)'), /Coco/), [true], 'Coco is the same file as the download');
    t.is(same(await files(t, '/media/Series'), /Sh.gun.*S01E/).filter(Boolean).length, 10, 'episodes of Shōgun');
    t.is((await paths(t, '/media/Kids')).filter((p) => /Dune|Coco/.test(p)), [], 'the folder that wasn\'t chosen');
  }
};
