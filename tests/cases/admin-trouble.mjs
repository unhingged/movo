import { runsAgain } from './_files.mjs';

// Work through the list until only what waits for somebody else is left
export default async (t) => {
  await t.see('qBittorrent doesn\'t answer');
  await t.see('21 GB left for movies and series');
  await t.see('Northlight refuses the key');
  await t.see('Blade Runner 2049: stalled');
  await t.see('Aftersun: nothing good enough yet');
  await t.see('qBittorrent and Northlight don\'t answer');
  await t.look('trouble');
  await runsAgain(t);
  await t.press('Test again');
  await t.see('qBittorrent answers, and 1 download carried on');
  await t.gone('qBittorrent doesn\'t answer');
  await t.look('answers');
  await t.press('See options', { inside: 'Blade Runner 2049: stalled' });
  await t.see('No progress for 40 minutes. At 6 hours movo takes the next best release by itself.');
  await t.look('stalled');
  await t.press('Take the next best now');
  await t.gone('Take the next best now');
  await t.look('next');
  if (t.real) {
    const p = await t.api('GET', '/requests/r3');
    t.is(p.request.stuck, null, 'what is in the way of Blade Runner 2049');
    t.is(/1080p.BluRay.x265-HARBOR/.test(p.request.release?.name ?? ''), false, 'the stalled release was taken again');
  }
  await t.go('overview');
  await t.gone('Blade Runner 2049: stalled');
  await t.press('See options', { inside: 'Aftersun: nothing good enough yet' });
  await t.see('7 releases found, and none of them fits.');
  await t.look('nothing');
};
