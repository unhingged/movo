// A viewer looks and watches, and is never offered to ask
export default async (t) => {
  await t.see('New in the library');
  await t.press('Show Knives Out');
  t.is(await t.count('My requests'), 0, 'My requests in the menu');
  t.is(await t.count('Ask for it'), 0, 'Ask for it');
  await t.look('discover');
  await t.go('title', { id: 'dune' });
  await t.see('Dune');
  t.is(await t.count('Ask for it'), 0, 'Ask for it on a title');
  await t.look('title');
  if (t.real) {
    const r = await t.page.request.post(`${t.at}/api/requests`, { headers: { 'X-Movo': '1' }, data: { titleId: 'm-438631' } });
    t.is(r.status(), 403, 'asking without the right');
  }
};
