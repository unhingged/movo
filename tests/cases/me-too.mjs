// Somebody asked for it already: join them, and it costs nothing
export default async (t) => {
  await t.see('Áron asked for it. Nóra decides.');
  await t.look('title');
  await t.press('Ask for it too');
  await t.see('Áron already asked for this. Join, and you both hear when it\'s ready. Joining doesn\'t use up a request.');
  await t.look('sheet');
  await t.press('Join');
  await t.gone('Ask for it too');
  await t.look('joined');
  await t.go('mine');
  await t.see('Past Lives');
  await t.see('You have 1 of 2 requests left this week.');
  await t.look('mine');
  if (t.real) {
    const l = await t.api('GET', '/requests'), all = l.waiting.lines.filter((x) => x.titleName === 'Past Lives');
    t.is(all.map((x) => x.by.map((p) => p.name)), [['Áron', 'Lili']], 'who asked for Past Lives');
  }
};
