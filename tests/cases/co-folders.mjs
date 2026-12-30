import { clean } from './_files.mjs';

// qBittorrent saves to /downloads, and movo has no folder with that name: pick the wrong one first, then the right one
export default async (t) => {
  if (t.real) { await t.press('Connect a download app'); await t.press('qBittorrent'); await t.type('Address', 'http://192.168.1.20:8080'); await t.type('Name', 'admin'); await t.type('Password', 'a-password'); }
  await t.press('Test and continue');
  await t.see('movo has no folder called /downloads', 15000);
  await t.see('One folder on the disk');
  await t.look('asks');
  await t.choose('movo calls it', '/archive/downloads');
  await t.press('Check this folder');
  await t.see('This is another folder.', 15000);
  await t.see('qBittorrent doesn\'t see the test file. Pick a different one.');
  await t.look('other');
  await t.choose('movo calls it', '/media/downloads');
  await t.press('Check this folder');
  await t.see('Downloads will arrive', 15000);
  await t.see('Same disk as the library, so a film is stored once');
  await t.look('same');
  await t.press('Connect');
  await t.see('qBittorrent is connected');
  await t.see('/downloads is /media/downloads for movo');
  await t.look('connected');
  if (t.real) {
    t.is((await t.api('GET', '/clients'))[0].folder, { theirs: '/downloads', ours: '/media/downloads' }, 'both names of the folder');
    await clean(t, '/media', '/archive');
  }
};
