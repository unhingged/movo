// Two files with unclear names: a person says what they are, and the files stay as they are
export default async (t) => {
  await t.see('2 files movo isn\'t sure about');
  await t.look('library');
  await t.press('arrival.2016.1080p.mkv');
  await t.see('Which title is this?');
  await t.see('The file stays where it is and keeps its name.');
  await t.look('sheet');
  await t.press('Arrival');
  await t.look('chosen');
  await t.press('Use this title');
  await t.see('It\'s Arrival');
  await t.see('A file movo isn\'t sure about');
  await t.look('one left');
  await t.press('dune part.mkv');
  await t.type('Search for the title', 'blade');
  await t.see('Matches');
  await t.look('searched');
  await t.type('Search for the title', 'dune');
  // With its year, so it is the one among the matches and not the file behind the sheet
  await t.press('Dune 2021');
  await t.press('Use this title');
  await t.see('It\'s Dune');
  await t.gone('movo isn\'t sure about');
  await t.look('sorted');
  if (t.real) {
    t.is((await t.api('GET', '/library/unsure')).length, 0, 'files without a title');
    const names = (await t.api('GET', '/library?take=60')).titles.map((x) => x.title.name);
    t.is(['Arrival', 'Dune'].filter((n) => names.includes(n)), ['Arrival', 'Dune'], 'in the library now');
    const files = (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json()).map((f) => f.path);
    t.is(['/media/Movies/arrival.2016.1080p.mkv', '/media/Movies/Dune/dune part.mkv'].filter((f) => files.includes(f)).length, 2, 'files where they were');
  }
};
