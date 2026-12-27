import { clean } from './_files.mjs';

// The temporary folder is inside the movie folder, so Jellyfin shows half a film. Another folder, and the running download moves along
export default async (t) => {
  await t.see('Unfinished downloads land in your library');
  await t.see('/media/Movies/incomplete is inside /media/Movies. Jellyfin would show half finished files as movies.');
  await t.look('overview');
  await t.press('Choose another folder');
  await t.see('Temporary folder');
  await t.look('sheet');
  await t.press('Use /ssd/unfinished');
  await t.press('Test and save');
  await t.see('New downloads start here', 15000);
  await t.see('Move the running download too');
  await t.see('They carry on where they were');
  // Behind the window the line is gone already
  await t.gone('Unfinished downloads land in your library');
  await t.look('tested');
  await t.press('Done');
  await t.gone('Unfinished downloads land in your library');
  await t.look('fine');
  if (t.real) {
    const p = await t.api('GET', '/files/places');
    t.is([p.unfinished.path, p.unfinished.fault], ['/ssd/unfinished', null], 'the temporary folder');
    await clean(t, '/ssd', '/media');
  }
};
