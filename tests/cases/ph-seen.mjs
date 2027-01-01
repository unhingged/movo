// Ticks for an episode, a season and everything, and Undo. Jellyfin is nowhere on the phone, also in a home that has it
export const phone = true;
export default async (t) => {
  await t.see('Next is episode 9');
  await t.press('Episode 9 is watched'); await t.see('Next is episode 10');
  // One episode: the same tick takes it back, so nothing has to say it
  await t.gone('is marked as watched'); await t.press('Episode 9 is watched'); await t.see('Next is episode 9');
  await t.press('Mark season 1 as watched'); await t.see('Season 1 is marked as watched'); await t.see('Season 1 is watched');
  await t.press('Mark all as watched'); await t.see('You have watched it'); await t.see('Watch again');
  await t.press('Mark all as watched'); await t.see('Andor isn\'t marked any more');
  t.is(await t.count('Jellyfin'), 0, 'Jellyfin on the page');
  t.is(await t.page.locator(`${t.scope} [data-do^="open:wa-more"]`).count(), 0, 'the three dots');
};
