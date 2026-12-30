import { files, fresh } from './_files.mjs';

// The disk a film downloads to is full: go around it this time, or always
export default async (t) => {
  await t.see('No room to download Past Lives');
  await t.see('and /ssd/unfinished has 3.2 GB left.');
  await t.look('overview');
  await t.press('See options');
  await t.see('Always do this when it\'s full');
  await t.see('movo can download it straight to /media/downloads');
  await t.see('In /ssd/unfinished now');
  await t.look('options');
  await t.press('Always do this when it\'s full');
  await t.press('Download it there');
  await t.gone('No room to download Past Lives');
  await t.look('going');
  await t.go('settings-places');
  await t.press('More settings');
  await t.see('Don\'t wait when it\'s full');
  await t.look('places');
  if (t.real) {
    t.is((await t.api('GET', '/files/places')).skipFull, true, 'don\'t wait when it is full');
    const d = (await t.api('GET', '/downloads')).now.find((x) => x.title.name === 'Past Lives');
    t.is([d?.stuck ?? null, d?.way[0]], [null, '/media/downloads'], 'the way of Past Lives');
  }
  const all = async () => [await files(t, '/media/Movies'), await files(t, '/media/downloads')], before = t.real && await all();
  await t.go('title', { id: 'past-lives' });
  await t.until('Ready to watch');
  if (t.real) {
    const [here, done] = (await all()).map((l, i) => fresh(l, before[i], /Past.Lives/));
    t.is([here.length, done.length, here[0]?.id, fresh(await files(t, '/ssd'), [], /Past.Lives/).length], [1, 1, done[0]?.id, 0], 'one file with two names, and none on the full disk');
  }
};
