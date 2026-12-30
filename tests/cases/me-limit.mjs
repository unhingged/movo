// Both asks of this week are used
export default async (t) => {
  await t.see('Dune');
  await t.press('Ask for it');
  await t.see('No requests left this week');
  await t.see('You can ask for 2 titles a week. The next one frees up on Wednesday. You can still join a request somebody else made.');
  await t.look('none left');
  await t.press('Done');
  // Joining still works
  await t.go('title', { id: 'past-lives' });
  await t.press('Ask for it too');
  await t.press('Join');
  await t.gone('Ask for it too');
  await t.go('mine');
  await t.see('Past Lives');
  await t.look('mine');
  if (t.real) {
    const l = await t.api('GET', '/requests');
    t.is(l.left.count, 0, 'requests left');
    // The server says no too, and not only the page
    const dune = (await t.api('GET', '/titles/search?q=Dune')).titles?.find((x) => x.name === 'Dune')?.id ?? 'm-438631', no = await t.page.request.post(`${t.at}/api/requests`, { headers: { 'X-Movo': '1' }, data: { titleId: dune } });
    t.is(no.status() >= 400, true, 'a request over the limit is refused');
    t.is((await t.api('GET', '/requests')).waiting.lines.some((x) => x.titleName === 'Dune'), false, 'Dune was asked for');
  }
};
