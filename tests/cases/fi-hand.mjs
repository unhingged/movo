import { files, fresh, paths } from './_files.mjs';

// A download somebody added in qBittorrent: leave it alone, take that back, and then file it
export default async (t) => {
  await t.see('Is this right? Arrival');
  await t.look('overview');
  await t.press('Look');
  await t.see('Added in qBittorrent');
  await t.look('check');
  await t.press('Leave it alone');
  await t.see('movo leaves Arrival to qBittorrent');
  await t.see('Nothing to check');
  if (t.real) t.is((await paths(t, '/media/Movies')).filter((p) => /Arrival/.test(p)), [], 'Arrival in the library');
  await t.press('Undo');
  await t.see('Added in qBittorrent');
  await t.press('Looks right');
  await t.see('Arrival is in the library', 15000);
  await t.see('Nothing to check');
  await t.look('filed');
  if (t.real) {
    const [here, done] = [fresh(await files(t, '/media/Movies'), [], /Arrival/), fresh(await files(t, '/media/downloads'), [], /Arrival/)];
    t.is([here.length, done.filter((f) => f.id === here[0]?.id).length], [1, 1], 'one file with two names');
  }
};
