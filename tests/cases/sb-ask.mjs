// Before somebody asks: the facts say which subtitles movo gets with the film, and the form for asking stays as short as it was
export default async (t) => {
  await t.see('Dune'); await t.see("What you'd get"); await t.see('Hungarian and English'); await t.see('movo gets them with it');
  await t.look('page');
  await t.gone('subtitles are here');
  await t.as('aron', 'title', { id: 'dune' }); await t.see('movo gets them with it'); await t.look('Áron');
  await t.as('lili', 'title', { id: 'dune' }); await t.see('movo gets them with it'); await t.see('German'); await t.look('Lili');
};
