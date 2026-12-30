// The last episode that is here is over. The next season can be asked for without leaving the player
import { start, wake } from './_play.mjs';

export default async (t) => {
  await start(t);
  await t.see('Season 2, episode 1'); await t.see('The next one isn\'t here yet');
  await t.look('it isn\'t here');
  await t.press('Ask for season 2');
  await t.see('You asked for it');
  await t.press('All right'); await t.gone('You asked for it');
  await wake(t); await t.press('Back');
  await t.see('Waiting for approval');
};
