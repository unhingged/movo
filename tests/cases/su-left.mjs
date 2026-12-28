// A folder that was left out: Settings shows it, one press asks about it again, and Undo leaves it out again
export default async (t) => {
  await t.see('Left out'); await t.see('/media/Movies/Clips'); await t.see('14 files, and new ones too');
  await t.look('left out');
  await t.press('Ask again');
  await t.see('movo asks about Clips again'); await t.gone('Left out');
  if (t.real) t.is((await t.api('GET', '/library/asks?take=1')).files, 14, 'files movo asks about');
  await t.press('Undo');
  await t.see('Left out');
  if (t.real) t.is([(await t.api('GET', '/library/asks?take=1')).files, (await t.api('GET', '/library/left')).folders.length], [0, 1], 'left out again');
  await t.press('Ask again');
  await t.gone('Left out');
  await t.go('library');
  await t.see('14 files movo isn\'t sure about');
  await t.look('library');
};
