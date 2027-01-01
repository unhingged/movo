import { files, paths } from './_files.mjs';

// Three downloads movo isn't sure about: a tag under More changes the folder, a rule is one press, and one press does the rest
export default async (t) => {
  await t.see('3 downloads movo isn\'t sure about'); await t.see('One press answers each.');
  await t.look('overview');
  await t.press('Answer');
  await t.see('3 left');
  await t.look('first');
  const film = (l, name) => l.filter((f) => name.test(f.path) && /\.mkv$/.test(f.path)), done = [];
  // The one that was answered stays readable while it leaves, next to the one that comes. So the next one is there when it stands alone and is another film
  const next = async () => {
    t.step = 'the next question';
    for (const until = Date.now() + 5000; ;) {
      const now = await t.words(), l = [...new Set(['Add Dune', 'Is this Dune', 'Where does Coco go', 'Add Shōgun', 'Is this Shōgun'].filter((x) => now.includes(x)).map((x) => /Dune|Coco|Shōgun/.exec(x)[0]))];
      if (l.length === 1 && !done.includes(l[0])) return l[0];
      if (Date.now() > until) throw new Error(`no new question, only: ${l.join(', ') || 'none'}`);
      await t.page.waitForTimeout(80);
    }
  };
  // The order differs on purpose: movo shows the newest first, and in the prototype all three are from the same moment
  for (let i = 0; i < 3; i++) {
    const name = await next(); done.push(name);
    if (name === 'Dune') {
      await t.see('For Áron'); await t.press('More'); await t.see('Tags');
      await t.press('Kids'); await t.see('/media/Kids/Dune (2021)');
      await t.press('Kids'); await t.see('/media/Movies/Dune (2021)');
      await t.press('Yes'); await t.see('Dune is in the library', 15000);
    } else if (name === 'Coco') {
      await t.see('Do the same next time'); await t.press('Animated movies'); await t.see('Coco is in the library', 15000);
    } else {
      await t.see('For Lili'); await t.press('More'); await t.press('Show all'); await t.press('Show fewer');
      await t.press('Yes'); await t.see('Shōgun is in the library', 15000);
    }
  }
  t.is(done.sort(), ['Coco', 'Dune', 'Shōgun'], 'what was answered');
  await t.see('All sorted');
  await t.look('none');
  if (t.real) {
    const got = await files(t, '/media/downloads'), same = (where, name) => film(where, name).map((f) => film(got, name).some((d) => d.id === f.id && d.size === f.size));
    t.is(same(await files(t, '/media/Movies/Dune (2021)'), /Dune/), [true], 'Dune is the same file as the download');
    t.is(same(await files(t, '/media/Animation/Coco (2017)'), /Coco/), [true], 'Coco is the same file as the download');
    t.is(same(await files(t, '/media/Series'), /Sh.gun.*S01E/).filter(Boolean).length, 10, 'episodes of Shōgun');
    t.is((await paths(t, '/media/Kids')).filter((p) => /Dune|Coco/.test(p)), [], 'the folder that wasn\'t chosen');
  }
};
