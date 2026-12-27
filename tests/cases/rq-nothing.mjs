// "Press Allow a small file to see what that gets, then Get this one now"
export default async (t) => {
  await t.see('Nothing fits');
  await t.look('nothing');
  await t.press('Small files');
  await t.see('Get this one now');
  await t.look('small');
  await t.press('Good on a TV');
  await t.see('7 releases found, and none of them fits.');
  await t.press('Allow a small file, 3.7 GB');
  await t.press('Tonight');
  await t.look('tonight');
  await t.press('Right away');
  await t.press('Get this one now');
  await t.see('Done. movo gets the 3.7 GB one.');
  await t.look('taken');
  if (t.real) t.is((await t.api('GET', '/requests/r5')).request.qualityId, 'small', 'the quality');
  await t.press('Undo');
  await t.see('Nothing good enough yet');
  await t.look('back');
};
