// A film goes on where somebody stopped, everything in it works with the keyboard, and the place is kept
import { has, key, plays, wake } from './_play.mjs';

export default async (t) => {
  await t.see('You stopped yesterday'); await t.see('At 1:04:12 of 2:49:00.');
  await t.look('the page');
  // Homes that have Jellyfin too find it here
  await t.press('More', { n: 0, inside: 'Trailer' }); await t.see('Open in Jellyfin');
  await t.look('another app');
  await t.press('Close');

  await t.press('Carry on, 1 h 45 min left');
  await plays(t); await t.see('Interstellar'); await t.see('Ends at');
  await wake(t); await t.look('the player');
  await key(t, 'Space'); await has(t, 'Play');
  await key(t, 'Space'); await has(t, 'Pause');
  await key(t, 'ArrowRight'); await t.see('10 seconds on');
  await key(t, 'm'); await has(t, 'Sound on');
  await key(t, 'm'); await has(t, 'Sound off');
  await key(t, 's'); await t.see('Sound and subtitles'); await key(t, 'Escape'); await t.gone('describes sounds');
  await key(t, 'Escape');
  await t.see('You stopped just now'); await t.see('Your copy');
  await t.press('From the start');
  await plays(t);
  await wake(t); await t.press('Back');
  await t.see('Your copy');
};
