// A series that goes on: what is out, what comes next, and movo fetches it and says so
export default async (t) => {
  await t.see('Only Murders in the Building');
  await t.see('New episodes');
  await t.look('title');
  await t.press('Get new episodes automatically');
  await t.press('Tell me when a new one is here');
  await t.look('followed');
  if (t.real) {
    const f = await t.api('GET', '/requests/title/s-107113/follow');
    t.is([f.running, f.get, f.tell], [true, true, true], 'followed');
  }
  await t.press('Tell me when a new one is here');
  if (t.real) t.is((await t.api('GET', '/requests/title/s-107113/follow')).tell, false, 'told no more');
  await t.as('aron', 'title', { id: 'only-murders' });
  await t.see('Tell me when a new one is here');
  t.is(await t.count('Get new episodes automatically'), 0, 'a member can\'t switch this on');
  await t.look('aron');
};
