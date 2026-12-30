// movo was to replace a film from before it, but the file had changed. So both are here, and whoever runs movo decides
const FILE = 'Parasite 2019 720p Korean.mkv';

export default async (t) => {
  const files = async () => (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json()).filter((f) => /Parasite \(2019\)\/.*\.mkv$/.test(f.path)).map((f) => f.path.split('/').at(-1));
  await t.see('Two copies are here');
  await t.see('movo kept the film you had. It isn\'t the same file any more.');
  await t.see(`/media/Movies/Parasite (2019)/${FILE}`);
  await t.look('asked');
  await t.press('Delete the old one');
  await t.see('Delete the old one?');
  await t.see(`movo deletes ${FILE}, 4.1 GB. This can't be undone. Subtitles you added yourself stay, and may not fit the new film.`);
  await t.look('sure');
  await t.press('Cancel');
  await t.see('Two copies are here');
  if (t.real) t.is((await files()).length, 2, 'after Cancel');
  await t.press('Delete the old one');
  await t.press('Delete it');
  await t.see('The old one is deleted');
  await t.gone('Two copies are here');
  await t.press('What happened');
  await t.see(`${FILE}, 4.1 GB, is deleted. Nóra said so`);
  await t.look('one');
  if (!t.real) return;
  const now = await files(); t.is([now.length, now.includes(FILE)], [1, false], 'the new one stays');
};
