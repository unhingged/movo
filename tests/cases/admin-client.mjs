import { files, fresh, runsAgain } from './_files.mjs';

// qBittorrent stopped answering, and a download waits for it. It's tested again, and the download carries on by itself
export default async (t) => {
  await t.see('qBittorrent doesn\'t answer');
  await t.see('1 download is waiting for it. Check that it\'s running on 192.168.1.20:8080, then test it.');
  await t.look('silent');
  await runsAgain(t);
  await t.press('Test again');
  await t.see('qBittorrent answers, and 1 download carried on');
  await t.gone('qBittorrent doesn\'t answer');
  await t.look('answers');
  await t.go('activity');
  await t.see('Past Lives');
  // movo hands it over during "Test again", and the prototype with the next step of its time
  await t.time(1);
  await t.see('Downloading now');
  await t.look('downloading');
  const all = async () => [await files(t, '/media/Movies'), await files(t, '/media/downloads')], before = t.real && await all();
  await t.go('title', { id: 'past-lives' });
  await t.until('Ready to watch');
  if (t.real) {
    const [here, done] = (await all()).map((l, i) => fresh(l, before[i], /Past.Lives/));
    t.is([here.length, done.length, here[0]?.id], [1, 1, done[0]?.id], 'one file with two names');
  }
};
