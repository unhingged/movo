// Forty files with unclear names: one press for the clear ones, one for a folder of home videos, one each for the rest. Skipping changes nothing
const files = async (t) => (await (await t.page.request.get(`${t.at}/stage/files?path=/media`)).json()).map((f) => `${f.path} ${f.size} ${f.id}`).filter((f) => f.startsWith('/media/Movies') || f.startsWith('/media/Series')).sort();

export default async (t) => {
  const before = t.real && await files(t);
  await t.see('40 files movo isn\'t sure about');
  await t.look('library');
  await t.press('40 files movo isn\'t sure about');
  await t.see('18 left');
  await t.look('page');
  await t.press('Skip');
  await t.see('17 left');
  if (t.real) t.is((await t.api('GET', '/library/asks?take=1')).files, 40, 'files movo asks about after skipping one');
  await t.press('Yes to the 10 clear ones');
  await t.see('The name fits, and nothing speaks against it. Take out what looks wrong.');
  await t.look('the clear ones');
  await t.press('Palm Springs');
  await t.press('Yes to 9');
  await t.see('9 titles sorted'); await t.see('8 left');
  await t.look('after the clear ones');
  await t.press('Undo');
  await t.see('17 left');
  if (t.real) t.is((await t.api('GET', '/library/asks?take=1')).files, 40, 'files movo asks about after Undo');
  await t.press('Yes to the 10 clear ones'); await t.press('Yes to all 10');
  await t.see('10 titles sorted'); await t.see('7 left');
  for (let i = 0; i < 7 && !(await t.words()).includes('What are these?'); i++) await t.press('Skip');
  await t.see('What are these?'); await t.see('Leave everything in Clips out');
  await t.look('clips');
  await t.press('Leave everything in Clips out');
  await t.see('Clips is left out');
  if (!t.real) return;
  const left = await t.api('GET', '/library/left'); t.is([left.folders.length, left.folders[0].path, left.folders[0].files], [1, '/media/Movies/Clips', 14], 'what is left out');
  t.is(await files(t), before, 'every file where it was');
};
