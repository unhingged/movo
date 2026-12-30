// movo took Dune for Arrival, and somebody notices later: the title page leads to the same question, and Undo is there as well
export default async (t) => {
  await t.press('Something is wrong with it');
  await t.press('It\'s something else');
  await t.see('Then movo files it under the right title.');
  await t.look('what is wrong');
  await t.press('Say what it is');
  await t.see('What is it, if not Arrival?'); await t.see('dune part');
  await t.look('question');
  await t.press('Dune, movie, 2021');
  await t.see('It\'s Dune'); await t.see('All sorted'); await t.see('Back to the library');
  await t.look('sorted');
  if (t.real) t.is((await t.api('GET', '/library?take=60')).titles.filter((x) => /^(Dune|Arrival)$/.test(x.title.name)).map((x) => x.title.name), ['Dune'], 'in the library');
  await t.press('Undo');
  await t.see('What is it, if not Arrival?');
  if (t.real) t.is((await t.api('GET', '/library?take=60')).titles.filter((x) => /^(Dune|Arrival)$/.test(x.title.name)).map((x) => x.title.name), ['Arrival'], 'in the library after Undo');
  await t.press('Dune, movie, 2021');
  await t.press('Back to the library');
  await t.gone('Arrival');
  if (t.real) t.is((await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies/Dune`)).json()).map((f) => f.path), ['/media/Movies/Dune/dune part.hu.srt', '/media/Movies/Dune/dune part.mkv'], 'the file, where it was');
};
