// localhost is movo itself inside its container. One press on the suggestion puts it right
export default async (t) => {
  if (t.real) { await t.press('Connect a download app'); await t.press('qBittorrent'); await t.type('Address', 'http://localhost:8080'); await t.type('Name', 'admin'); await t.type('Password', 'a-password'); }
  await t.look('sign');
  await t.press('Test and continue');
  await t.see('localhost is movo itself here.', 15000);
  await t.look('localhost');
  await t.press('Use 192.168.1.20:8080 and test');
  await t.see('Downloads will arrive', 15000);
  await t.look('arrives');
  await t.press('Connect');
  await t.see('qBittorrent is connected');
  await t.see('Add SABnzbd');
  await t.look('connected');

  // Usenet has nothing to share, so its window never says that a film is stored once and keeps being shared
  await t.press('Add SABnzbd'); await t.type('Address', 'http://192.168.1.20:8085'); await t.type('API key', 'an-invented-key');
  await t.look('usenet-sign');
  await t.press('Test and continue');
  await t.see('Downloads will arrive', 15000);
  await t.see(t.real ? 'Same disk as the library, so movo just moves it' : 'Same disk as the library, so a film is stored once');
  await t.look('usenet');
  await t.press('Connect');
  await t.see('SABnzbd is connected');
  if (t.real) t.is((await t.api('GET', '/clients')).map((a) => [a.address, a.answers, a.folder?.ours]), [['http://192.168.1.20:8080', true, '/media/downloads'], ['http://192.168.1.20:8085', true, '/media/downloads']], 'the download apps');
};
