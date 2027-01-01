import { files } from './_files.mjs';

// The disk is nearly full and Past Lives doesn't fit: the largest titles come first, Show more brings the others, and only the chosen ones go
export default async (t) => {
  await t.see('6.4 GB left for movies and series');
  await t.see('1 title needs more than that and waits until there is room.');
  await t.look('low');
  await t.press('Make room');
  await t.see('Choose what can go.');
  await t.see('The 12 largest of');
  await t.see('Past Lives needs');
  await t.look('room');
  const names = t.real && (await t.api('GET', '/files/room')).titles, before = t.real && await files(t, '/media');
  await t.press('Show more');
  await t.see(', the largest first.');
  await t.gone('Show more');
  await t.look('all');
  const pick = await t.page.evaluate(() => [...document.querySelectorAll('[role=checkbox]')].slice(0, 2).map((e) => e.querySelector('b').textContent));
  for (const name of pick) await t.press(name);
  await t.see('more than now');
  await t.press('Delete 2 titles');
  await t.see(`${pick[0]} and ${pick[1]} will be deleted from the disk. This can't be undone.`);
  await t.look('sure');
  await t.press('Delete');
  await t.see('freed, and 1 download carried on', 15000);
  await t.gone('6.4 GB left for movies and series');
  await t.look('roomy');
  if (t.real) {
    const after = await files(t, '/media'), left = after.map((f) => f.path), went = before.filter((f) => !left.includes(f.path)).map((f) => f.path);
    t.is(went.length > 1, true, 'something was deleted');
    t.is(went.filter((p) => !pick.some((n) => p.normalize('NFC').includes(`/${n}`))), [], 'files of other titles that went');
    t.is(names.length > 2, true, 'titles to choose from');
  }
};
