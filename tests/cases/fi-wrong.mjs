import { files } from './_files.mjs';

// A series in the wrong folder: one tag off, and movo moves it. Every file stays the same file
export default async (t) => {
  await t.see('Filed lately');
  await t.see('/media/Kids series/Arcane (2021)');
  await t.look('lately');
  await t.press('Arcane');
  await t.see('/media/Kids series/Arcane (2021)');
  await t.look('sheet');
  const before = t.real && await files(t, '/media/Kids series/Arcane (2021)');
  if (t.real) t.is(before.length > 0, true, 'files of Arcane before');
  await t.press('Kids');
  await t.see('/media/Series/Arcane (2021)');
  await t.see('Same disk, so it takes no time.');
  await t.see('movo remembers this for Arcane, so the next season goes there too.');
  await t.look('off');
  await t.press('Move it');
  await t.see('Arcane is in /media/Series now', 15000);
  await t.see('/media/Series/Arcane (2021)');
  await t.look('moved');
  const row = (l) => l.map((f) => [f.path.split('/').slice(3).join('/'), f.size, f.id]);
  if (t.real) {
    t.is(row(await files(t, '/media/Series/Arcane (2021)')), row(before), 'the same files in the other folder');
    t.is((await files(t, '/media/Kids series')).length, 0, 'what is left in the old folder');
  }
  await t.press('Undo');
  await t.see('/media/Kids series/Arcane (2021)', 15000);
  if (t.real) t.is(row(await files(t, '/media/Kids series/Arcane (2021)')), row(before), 'the same files, back again');
};
