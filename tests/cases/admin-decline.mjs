// A no with a reason from the list, one in own words, and taking it back
export default async (t) => {
  await t.see('They hear back as soon as you decide.');
  await t.look('requests');
  await t.press('Decline Slow Horses');
  await t.see('Decline Slow Horses');
  await t.see('Lili and Áron will see the reason you choose.');
  await t.look('sheet');
  await t.press('There isn\'t enough space right now');
  await t.press('Decline');
  await t.see('Declined');
  await t.look('declined');
  await t.press('Undo');
  await t.see('Lili and Áron, 1 h ago. Seasons 1 and 2');
  await t.look('back');
  await t.press('Decline Past Lives');
  await t.press('Write your own');
  await t.look('own');
  await t.type('Your reason', 'We have it on disc');
  await t.press('Decline');
  await t.gone('Your reason');
  if (t.real) {
    const l = await t.api('GET', '/requests'), r = l.declined.lines.find((x) => x.titleName === 'Past Lives');
    t.is([r?.state, r?.declinedBecause], ['declined', 'We have it on disc'], 'Past Lives');
    t.is(l.waiting.lines.map((x) => x.titleName), ['Slow Horses'], 'what still waits');
  }
  // The prototype has everybody on one screen, so its message stays when somebody else looks
  await t.gone('Undo', 9000);
  await t.as('aron', 'mine');
  await t.see('Nóra: We have it on disc');
  await t.look('aron');
};
