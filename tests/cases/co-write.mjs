// movo may look into a folder but not write there: it says why, who has to allow it, and doesn't take the folder
export default async (t) => {
  // The prototype opens with the sheet, the real app with the page behind it
  if (t.real) await t.press('Add a folder');
  await t.see('archive');
  await t.look('disks');
  await t.press('archive');
  await t.press('Old movies');
  await t.see('movo can\'t add files');
  await t.see('movo may look but not write here');
  await t.see('permission to write to it, then check again. Or pick another folder.');
  await t.look('locked');
  if (t.real) t.is((await t.api('GET', '/library/folders')).some((f) => /Old movies/.test(f.path)), false, 'the folder in the library');
};
