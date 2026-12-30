// The trailer takes the place of the picture, only after a press, and Close or Escape brings the page back
import { CLOSE, focus, part, tidy, TRAILER } from './_title.mjs';

const plays = 'Trailer, from YouTube', words = (t) => part(t, '.ti-say', 'e.inert');
export default async (t) => {
  if (t.real) {
    await t.see('The trailer comes from YouTube, only when you press it.');
    t.is(t.youtube.asked, [], 'asked of YouTube before anybody pressed');
    await t.press(TRAILER);
  }
  await t.see(plays); await t.see("YouTube's terms"); await t.see("Google's privacy policy");
  await t.look('plays');
  t.is(await words(t), true, 'the words behind it can\'t be reached');
  if (t.real) {
    await focus(t, CLOSE);
    t.is(await t.page.evaluate(() => { const f = document.querySelector('iframe'), b = f.getBoundingClientRect(), a = new URL(f.src); return [a.origin + a.pathname.replace(/[^/]+$/, ''), a.searchParams.get('autoplay'), a.searchParams.get('playsinline'), f.referrerPolicy, b.width >= 200 && b.height >= 200]; }), ['https://www.youtube-nocookie.com/embed/', '1', '1', 'strict-origin-when-cross-origin', true], 'the player');
    // Nothing lies over it: at every point there is the player itself
    t.is(await t.page.evaluate(() => { const f = document.querySelector('iframe'), b = f.getBoundingClientRect(), off = []; for (let x = 1; x < 20; x++) for (let y = 1; y < 12; y++) { const at = [b.x + (b.width * x) / 20, b.y + (b.height * y) / 12], e = document.elementFromPoint(...at); if (at[1] < innerHeight && e !== f) off.push(e?.className); } return off; }), [], 'what lies over the player');
    t.is([t.youtube.asked.length, t.youtube.from], [1, [`${t.at}/`]], 'asked once, and YouTube hears only which movo asks');
  }
  await t.press(CLOSE);
  await t.gone(plays);
  t.is(await words(t), false, 'the words are back');
  await t.look('page'); await tidy(t);
  if (t.real) t.is(await t.count('The trailer comes from YouTube, only when you press it.'), 0, 'says it once more to somebody who knows');

  // With the keyboard alone: open, close with Escape, and the keyboard is where it was
  await focus(t, TRAILER);
  await t.page.keyboard.press('Enter');
  await t.see(plays); await focus(t, CLOSE);
  await t.page.keyboard.press('Escape');
  await t.gone(plays); await focus(t, TRAILER);
  await t.page.keyboard.press('Space');
  await t.see(plays); await focus(t, CLOSE);
  await t.page.keyboard.press('Enter');
  await t.gone(plays); await focus(t, TRAILER);

  if (!t.real) return;
  // Over, so it goes by itself
  t.youtube.is = 'ends'; await t.press(TRAILER); await t.see(plays); await t.gone(plays); await focus(t, TRAILER);
  // A page that was left doesn't play on, and doesn't begin again
  t.youtube.is = 'plays'; await t.press(TRAILER); await t.see(plays);
  const asked = t.youtube.asked.length;
  await t.go('library'); await t.see('Library'); await t.page.waitForTimeout(500);
  t.is(await t.page.evaluate(() => document.querySelectorAll('iframe').length), 0, 'players after the page was left');
  await t.go('title', { id: 'shogun' }); await t.see('More like this');
  t.is([t.youtube.asked.length, await t.count(plays)], [asked, 0], 'asked again without a press');
};
