import { clean, paths } from './_files.mjs';

// The fast disk isn't connected: choose a folder on a disk that is there
export default async (t) => {
  await t.see('Fast disk isn\'t there');
  await t.see('movo can\'t find /ssd/unfinished. Connect the disk again, or choose another folder. Until then new downloads wait.');
  await t.see('Fast disk isn\'t connected');
  await t.gone('All set, nothing to do here');
  await t.look('gone');
  await t.press('Choose another folder');
  await t.look('sheet');
  await t.press('Use /media/unfinished');
  await t.press('Test and save');
  await t.see('New downloads start here', 15000);
  await t.look('tested');
  await t.press('Done');
  await t.gone('Fast disk isn\'t there');
  await t.see('All set, nothing to do here');
  await t.see('/media/unfinished');
  await t.look('there');
  if (t.real) {
    const p = await t.api('GET', '/files/places');
    t.is([p.unfinished.path, p.unfinished.there, p.unfinished.fault, p.oneDisk], ['/media/unfinished', true, null, true], 'the separate folder');
    t.is((await paths(t, '/ssd')), [], 'nothing was made where the disk should be');
    await clean(t, '/media');
  }
};
