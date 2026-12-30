// A film from before movo gives way to a better copy, but only after somebody who runs movo read which file goes
const FILE = 'Interstellar 2014 1080p English.mkv', SURE = `movo deletes ${FILE}, 6.2 GB, once the new one is in its place. This can't be undone. Subtitles you added yourself stay, and may not fit the new film.`;

export default async (t) => {
  const files = async () => (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json()).filter((f) => /Interstellar \(2014\)\/.*\.mkv$/.test(f.path)).map((f) => f.path.split('/').at(-1));
  await t.press('Find another copy');
  await t.see('You had it before movo. Once the new one is in its place, movo deletes it, and this can\'t be undone.');
  await t.see('What the indexers have');
  await t.look('better');
  await t.press('Get this');
  await t.see('Replace the film you have?'); await t.see(SURE);
  await t.look('sure');
  await t.press('Cancel');
  await t.see('Find another copy');
  if (t.real) t.is(await files(), [FILE], 'after Cancel');
  await t.press('Get this');
  await t.press('Replace it');
  await t.see('Getting the');
  await t.see('A better copy is on its way.');
  await t.look('coming');
  if (t.real) t.is(await files(), [FILE], 'while the new one comes');
  await t.go('requests');
  await t.press('Interstellar');
  await t.until('Get a better one', 120);
  await t.press('What happened');
  await t.see(`Nóra said that ${FILE}, 6.2 GB, goes when the new one is here`);
  await t.see(`${FILE}, 6.2 GB, is deleted. Nóra said so`);
  await t.gone('Two copies are here');
  await t.look('done');
  if (!t.real) return;
  const now = await files(); t.is([now.length, now.includes(FILE)], [1, false], 'only the new one is left');
};
