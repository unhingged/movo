// A member says what is wrong, and whoever runs movo finds another copy
export default async (t) => {
  await t.see('Ready to watch');
  await t.look('title');
  await t.as('aron', 'title', { id: 'coco' });
  await t.press('Something is wrong with it');
  await t.see('Nóra gets a message and can find another copy.');
  await t.look('what');
  await t.press('Bad picture or sound');
  await t.press('Send');
  await t.see('Sent. You hear when there is another copy.');
  await t.see('You said something is wrong');
  await t.look('sent');
  await t.as('nora', 'title', { id: 'coco' });
  await t.see('Áron');
  await t.look('nora');
  await t.press('Find another copy');
  await t.see('It stays until the new one is complete.');
  await t.see('What the indexers have');
  await t.look('better');
  await t.press('Get this');
  await t.see('Getting the');
  await t.see('A better copy is on its way.');
  await t.look('coming');
  if (t.real) {
    const r = await t.api('GET', '/titles/m-354912'), files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json();
    t.is([r.standing.kind, r.request?.titleName], ['onTheWay', 'Coco'], 'where Coco stands');
    t.is(files.filter((f) => /Coco.*\.mkv$/.test(f.path)).length, 1, 'the old copy stays while the new one comes');
  }
};
