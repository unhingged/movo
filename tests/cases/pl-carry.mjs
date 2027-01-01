// What somebody has begun stands on Discover. It goes off the row and comes back, and nobody else sees it
export default async (t) => {
  await t.see('Carry on watching'); await t.see('1 h 45 min left'); await t.see('Season 1, episode 9. 47 min'); await t.see('Season 1, episode 4. 25 min left');
  await t.look('the row');
  await t.press('Take Andor off this row');
  await t.see('Andor is off this row'); await t.gone('Season 1, episode 9');
  await t.press('Undo');
  await t.see('Season 1, episode 9. 47 min');
  await t.press('About Andor');
  await t.see('Next is episode 9'); await t.see('Watch episode 9');
  await t.look('the series');
  await t.as('lili', 'discover');
  await t.see('Popular this week'); await t.gone('Carry on watching');
};
