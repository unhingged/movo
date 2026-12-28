// Two files with unclear names: one press each says what they are, Undo takes it back, and the files stay as they are
export default async (t) => {
  await t.see('2 files movo isn\'t sure about');
  await t.look('library');
  await t.press('2 files movo isn\'t sure about');
  await t.see('Is this Arrival?'); await t.see('Movie, 2016'); await t.see('The file gives no year'); await t.see('It runs 1 h 56 min, as long as the film'); await t.see('2 left');
  await t.look('first');
  await t.press('Yes');
  await t.see('It\'s Arrival'); await t.see('Which one is it?'); await t.see('1 left');
  await t.look('which');
  await t.press('Undo');
  await t.see('Is this Arrival?'); await t.see('2 left');
  if (t.real) t.is((await t.api('GET', '/library/asks?take=5')).files, 2, 'files movo asks about after Undo');
  await t.page.keyboard.press('Enter');
  await t.see('Which one is it?');
  await t.press('None of these');
  await t.see('What is it then?');
  await t.type('Search for the title', 'blade');
  await t.see('Nothing else is called "blade"');
  await t.look('searched');
  await t.press('Never mind');
  await t.see('Which one is it?');
  await t.press('Dune, movie, 2021');
  await t.see('It\'s Dune'); await t.see('All sorted'); await t.see('movo asks here when it isn\'t sure again.');
  await t.look('sorted');
  await t.go('library');
  await t.gone('movo isn\'t sure about');
  if (t.real) {
    t.is((await t.api('GET', '/library/asks?take=5')).questions, 0, 'questions');
    const names = (await t.api('GET', '/library?take=60')).titles.map((x) => x.title.name);
    t.is(['Arrival', 'Dune'].filter((n) => names.includes(n)), ['Arrival', 'Dune'], 'in the library now');
    const files = (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json()).map((f) => f.path);
    t.is(['/media/Movies/arrival.1080p.mkv', '/media/Movies/Dune/dune part.mkv'].filter((f) => files.includes(f)).length, 2, 'files where they were');
  }
};
