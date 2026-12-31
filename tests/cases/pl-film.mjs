// A film goes on where somebody stopped, everything in it works with the keyboard, and the place is kept
import { has, key, plays, wake } from './_play.mjs';

const minute = (t) => t.page.evaluate((s) => Math.floor(Number(document.querySelector(s).querySelector('.wp-bar').getAttribute('aria-valuenow')) / 60), t.scope);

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
  // The pointer at the bar shows what is there, with its chapter and a small picture
  const bar = await t.page.locator(`${t.scope} .wp-bar`).boundingBox(); await t.page.mouse.move(bar.x + bar.width / 2, bar.y + bar.height / 2, { steps: 3 }); await t.see('Water'); await t.see('1:24:');
  t.is(await t.page.evaluate((s) => document.querySelector(s).querySelector('.wp-peek :is(img, .wp-cut)')?.getBoundingClientRect().width > 100, t.scope), true, 'a small picture above the bar'); await wake(t);
  // Each letter opens its own, and the same letter closes it again
  await key(t, 's'); await t.see('When they come'); await key(t, 'a'); await t.see('Dolby TrueHD 5.1'); await t.gone('When they come'); await key(t, 'a'); await t.gone('Dolby TrueHD 5.1');
  await key(t, 'i'); await t.see('From the beginning'); await t.see('2 h 49 min'); await t.look('what it is');
  await key(t, 'e'); await t.see('The ring'); await t.gone('From the beginning'); await t.look('the chapters');
  await key(t, 'ArrowRight'); await key(t, 'Enter'); await t.gone('The ring'); await wake(t); t.is(await minute(t), 75, 'the minute it is at after "Water"');
  // The arrows walk through the words, and up from the row leads back to them
  await key(t, 'e'); await key(t, 'ArrowUp'); await key(t, 'ArrowLeft'); await key(t, 'Enter'); await t.see('From the beginning'); await key(t, 'Escape'); await t.gone('From the beginning');
  // Back to where it was, so the page can say it
  await t.page.locator(`${t.scope} .wp-bar`).focus(); await key(t, 'Home'); t.is(await minute(t), 0, 'the minute after Home');
  for (let i = 0; i < 9; i++) await key(t, 'ArrowRight');
  await key(t, 'Escape');
  await t.see('You stopped just now'); await t.see('Your copy');
  await t.press('From the start');
  await plays(t);
  await wake(t); await t.press('Close');
  await t.see('Your copy');
};
