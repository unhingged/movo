// Ticks for an episode, a season and everything, and Undo
export default async (t) => {
  await t.see('Next is episode 9'); await t.look('the series');
  await t.press('Episode 9 is watched');
  await t.see('Next is episode 10');
  // One episode: the same tick takes it back, so nothing has to say it
  await t.gone('is marked as watched'); await t.press('Episode 9 is watched'); await t.see('Next is episode 9');
  await t.press('Mark season 1 as watched');
  await t.see('Season 1 is marked as watched'); await t.see('Next is episode 1'); await t.see('Season 1 is watched');
  await t.press('Undo'); await t.see('Next is episode 9'); await t.press('Mark season 1 as watched'); await t.see('Season 1 is watched');
  await t.look('a season');
  await t.press('Mark all as watched');
  await t.see('Andor is marked as watched'); await t.see('You have watched it'); await t.see('Watch again');
  await t.look('all of it');
  await t.press('Mark all as watched');
  await t.see('Andor isn\'t marked any more'); await t.see('episodes are here');
  // So it is something they haven't seen again, and films they have begun aren't
  await t.go('search');
  await t.see('Here, and you haven\'t seen them'); await t.see('Andor');
  await t.look('what they haven\'t seen');
};
