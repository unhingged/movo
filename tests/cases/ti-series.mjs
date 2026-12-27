// Season 1 is here and season 2 isn't: look at both, then a member asks for the second
export default async (t) => {
  await t.see('Season 1 is here');
  await t.see('Season 2 isn\'t.');
  await t.see('19 episodes');
  await t.look('title');
  await t.press('Season 2, Not here');
  await t.see('10 episodes, 2025');
  await t.look('season 2');
  await t.press('Season 1, All here');
  await t.see('9 episodes, 2022');
  await t.look('season 1');
  // Áron has a browser of their own, which knows nothing of the season Nóra pressed
  await t.proto(() => { delete Movo.stage.screens.find((s) => s.kind === 'web').f.ti; });
  await t.as('aron', 'title', { id: 'severance' });
  await t.see('Something is wrong with it');
  await t.look('aron');
  await t.press('Ask for season 2');
  await t.see('Already here');
  await t.look('sheet');
  await t.press('Ask');
  await t.see('Season 2: waiting for approval.');
  await t.look('asked');
  if (t.real) {
    const l = await t.api('GET', '/requests'), r = l.waiting.lines.find((x) => x.titleName === 'Severance');
    t.is([r?.state, r?.seasons, r?.by.map((p) => p.name)], ['asked', [2], ['Áron']], 'the request for Severance');
  }
};
