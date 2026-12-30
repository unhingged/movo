import { clean } from './_files.mjs';

// Nothing downloads yet: an example without folders, and one button that connects a program. After that there is nothing to do
export default async (t) => {
  await t.see('Nothing downloads yet');
  await t.see('Until you connect one, approved requests wait.');
  await t.see('What happens to a new film');
  await t.see('It stays here and is shared, so others can get it too.');
  await t.see('Same film, stored once');
  await t.see('With a proper name, ready to watch.');
  await t.gone('All set, nothing to do here');
  await t.gone('/media/downloads');
  await t.look('none');
  await t.press('More settings');
  await t.see('How it gets into your library');
  await t.gone('Test with a small file');
  await t.look('more');
  await t.press('More settings');
  await t.gone('How it gets into your library');
  await t.press('Connect a download app');
  await t.press('qBittorrent');
  await t.type('Address', 'http://192.168.1.20:8080'); await t.type('Name', 'admin'); await t.type('Password', 'a-password');
  await t.look('sign');
  await t.press('Test and continue');
  await t.see('Downloads will arrive', 15000);
  await t.see('Same disk as the library, so a film is stored once');
  await t.press('Connect');
  await t.see('qBittorrent is connected');
  await t.see('All set, nothing to do here');
  await t.gone('Nothing downloads yet');
  await t.see('qBittorrent keeps it here and shares it, so others can get it too.');
  await t.see('/media/downloads');
  await t.look('connected');
  if (t.real) {
    t.is((await t.api('GET', '/clients')).map((a) => [a.name, a.answers, a.folder?.ours]), [['qBittorrent', true, '/media/downloads']], 'the download app');
    await clean(t, '/media');
  }
};
