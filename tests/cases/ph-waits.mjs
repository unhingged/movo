// The last episode that is here is over. The next season can be asked for without leaving the player, in the card and under the episodes
export const phone = true;
export default async (t) => {
  await t.see('Season 2, episode 1'); await t.see('The next one isn\'t here yet');
  await t.press('Not now'); await t.gone('The next one isn\'t here yet');
  await t.see('Season 2 isn\'t here yet. Ask now, and it may be here when you get there.');
  await t.press('Ask for season 2'); await t.see('You asked for it.');
  await t.press('Back'); await t.press('Requests'); await t.see('Waiting for Nóra'); await t.see('Severance');
};
