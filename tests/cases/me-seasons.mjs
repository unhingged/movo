// Only two seasons of a series, and one request for both
export default async (t) => {
  await t.see('The Bear');
  await t.see('What you\'d get', 20000);
  await t.look('title');
  await t.press('Ask for it');
  await t.see('This counts as one request, however many seasons.');
  await t.look('sheet');
  await t.press('Choose none');
  await t.press('Season 1');
  await t.press('Season 2');
  await t.look('chosen');
  await t.press('Ask');
  await t.see('Nóra hears about The Bear');
  await t.look('asked');
  if (t.real) {
    const l = await t.api('GET', '/requests'), r = l.waiting.lines.find((x) => x.titleName === 'The Bear');
    t.is([r?.state, r?.seasons], ['asked', [1, 2]], 'the request for The Bear');
    t.is(l.left.count, 1, 'requests left');
  }
};
