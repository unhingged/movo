// A member finds a movie on Discover and asks for it. The people who run movo decide
export default async (t) => {
  await t.see('Popular this week');
  // Somebody who chooses one by hand keeps it: nothing moves on by itself any more
  await t.press('Show Dune');
  await t.see('Dune');
  await t.look('discover');
  await t.press('Ask for it');
  await t.see('Nóra gets a message and decides. You hear back either way. You have 2 of 5 requests left this week.');
  await t.look('sheet');
  await t.press('Ask');
  await t.see('Nóra hears about Dune');
  await t.look('asked');
  await t.go('mine');
  await t.see('You have 1 of 5 requests left this week.');
  await t.look('mine');
  if (t.real) {
    const l = await t.api('GET', '/requests'), r = l.waiting.lines.find((x) => x.titleName === 'Dune');
    t.is([r?.state, r?.by.map((p) => p.name)], ['asked', ['Áron']], 'the request for Dune');
    t.is(l.left.count, 1, 'requests left');
  }
  // Changed your mind: it goes, and comes back
  await t.press('Withdraw Dune');
  await t.see('Dune was withdrawn');
  await t.see('You have 2 of 5 requests left this week.');
  await t.press('Undo');
  await t.see('You have 1 of 5 requests left this week.');
};
