import { clean } from './_files.mjs';

// A temporary folder of its own for unfinished downloads: switch it on with the suggested one, then try one qBittorrent can't see
export default async (t) => {
  await t.see('No folder of its own. qBittorrent decides where they wait');
  await t.look('off');
  await t.press('Use a temporary folder');
  await t.see('Downloads stay out of sight until they\'re whole');
  await t.see('/ssd/unfinished');
  await t.see('A fast disk is a good place');
  await t.look('suggested');
  await t.press('Test and save');
  await t.see('New downloads start here', 15000);
  await t.see('movo and qBittorrent both reach /ssd/unfinished.');
  for (const step of ['Put a small test file in /ssd/unfinished', 'See if qBittorrent finds it', 'Move it to /media/downloads', 'Another disk, so a large film takes a minute or two']) await t.see(step);
  await t.look('tested');
  await t.press('Done');
  await t.see('Only while it downloads');
  await t.see('Copied over');
  await t.see('Skip it when it\'s full');
  await t.look('on');
  if (t.real) {
    const p = await t.api('GET', '/files/places');
    t.is([p.temp, p.unfinished.path, p.unfinished.there, p.unfinished.fault], [true, '/ssd/unfinished', true, null], 'the temporary folder');
    await clean(t, '/ssd', '/media/downloads');
  }
  await t.press('Change the temporary folder');
  await t.press('Change');
  await t.see('Choose a folder');
  await t.look('pick');
  await t.press('Up one folder');
  await t.press('archive');
  await t.press('New folder');
  await t.type('Name of the new folder', 'half');
  await t.press('Make it');
  await t.see('/archive/half');
  await t.look('picked');
  await t.press('Use this folder');
  await t.press('Test and save');
  await t.see('qBittorrent can\'t see this folder', 15000);
  await t.see('Its container has no /archive. Add it to the compose file, the same way movo has it, or use another folder.');
  await t.look('blind');
  if (t.real) t.is((await t.api('GET', '/files/places')).unfinished.path, '/ssd/unfinished', 'a folder that doesn\'t work isn\'t saved');
  await t.press('Use /ssd/unfinished');
  await t.press('Test and save');
  await t.see('New downloads start here', 15000);
  await t.press('Done');
  await t.see('/ssd/unfinished. ');
  await t.look('back');
  if (t.real) await clean(t, '/ssd', '/archive', '/media/downloads');
};
