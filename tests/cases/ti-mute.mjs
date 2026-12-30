// A trailer that YouTube doesn't let play here, no way to YouTube at all, and one that is only refused the first time
import { CLOSE, focus, part, TRAILER } from './_title.mjs';

export default async (t) => {
  const no = "YouTube doesn't play this one here";
  if (t.real) { t.youtube.is = 'refused'; await t.press(TRAILER); }
  await t.see(no); await t.see('It may have been taken down, or not be allowed in this country.');
  await t.look('refused');
  t.is(await part(t, '.ti-no a', 'e.href'), 'https://www.youtube.com/results?search_query=Slow%20Horses%20trailer', 'Open YouTube leads there');
  // Every trailer had its turn before movo says no
  if (t.real) t.is(new Set(t.youtube.asked.map((a) => new URL(a).pathname)).size, 2, 'different trailers it tried');
  await t.press(CLOSE);
  await t.gone(no); await t.see('More like this');
  await t.look('page');

  if (!t.real) return;
  await focus(t, TRAILER);
  t.youtube.is = 'refused once'; t.youtube.asked.length = 0;
  await t.press(TRAILER); await t.see('Trailer, from YouTube'); await t.gone(no);
  t.is(t.youtube.asked.length, 2, 'the second trailer plays when the first may not');
  await t.press(CLOSE); await t.gone('Trailer, from YouTube');

  // No internet: said at once, and Try again works when it is back
  const off = 'No way to YouTube right now';
  t.youtube.asked.length = 0;
  await t.page.context().setOffline(true);
  await t.press(TRAILER); await t.see(off); await t.see('The trailer is on the internet. What is in your library still plays.');
  t.is(t.youtube.asked, [], 'asked without a network');
  await t.look('no way');
  await t.page.context().setOffline(false); t.youtube.is = 'plays';
  await t.press('Try again'); await t.see('Trailer, from YouTube'); await focus(t, CLOSE);
  await t.page.keyboard.press('Escape'); await t.gone('Trailer, from YouTube');
  // It is asked, and nobody ever answers
  t.youtube.is = 'silent';
  await t.press(TRAILER); await t.see('Asking YouTube'); await t.see(off, 16000);
  await t.press(CLOSE); await t.gone(off);
};
