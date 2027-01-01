// The last episode that is here is over. The next season can be asked for without leaving the player
import { key, start, wake } from './_play.mjs';

export default async (t) => {
  await start(t);
  await t.see('Season 2, episode 1'); await t.see('The next one isn\'t here yet');
  await t.look('it isn\'t here');
  // Nobody answers the first time: it says so over the film, and offers it again
  if (t.real) {
    await t.page.route((u) => u.pathname === '/api/requests', (r) => r.fulfill({ status: 503, body: '' }), { times: 1 }); t.refused(503);
    await t.press('Ask for season 2'); await t.see("That didn't work"); await t.see('Ask for season 2'); await t.press('Try again');
  } else await t.press('Ask for season 2');
  await t.see('You asked for it');
  await t.press('All right'); await t.gone('You asked for it');
  // With the episodes it says the same
  await key(t, 'e'); await t.see("Season 2 isn't here yet."); await t.see('You asked for it.'); await t.look('the episodes'); await key(t, 'Escape'); await t.gone("Season 2 isn't here yet.");
  await wake(t); await t.press('Close');
  await t.see('Waiting for approval');
};
