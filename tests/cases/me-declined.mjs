// A no with its reason, and asking once more
export default async (t) => {
  await t.see('Nóra: We have it on disc, on the shelf by the TV');
  await t.look('mine');
  await t.press('Past Lives');
  await t.see('We have it on disc, on the shelf by the TV');
  // movo asks the indexers first, and that takes a moment
  await t.see('What you\'d get');
  await t.look('title');
  await t.press('Ask again');
  await t.see('Nóra gets a message and decides.');
  await t.press('Ask');
  await t.see('Waiting for approval');
  await t.gone('This was declined');
  await t.look('asked');
  if (t.real) {
    const l = await t.api('GET', '/requests');
    t.is(l.waiting.lines.some((x) => x.titleName === 'Past Lives'), true, 'Past Lives waits again');
  }
};
