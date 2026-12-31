// The last episode that is here is over. The next season can be asked for without leaving the player
import { key, start, wake } from './_play.mjs';

export default async (t) => {
  await start(t);
  await t.see('Season 2, episode 1'); await t.see('The next one isn\'t here yet');
  await t.look('it isn\'t here');
  await t.press('Ask for season 2');
  await t.see('You asked for it');
  await t.press('All right'); await t.gone('You asked for it');
  // With the episodes it says the same
  await key(t, 'e'); await t.see("Season 2 isn't here yet."); await t.see('You asked for it.'); await t.look('the episodes'); await key(t, 'Escape'); await t.gone("Season 2 isn't here yet.");
  await wake(t); await t.press('Close');
  await t.see('Waiting for approval');
};
