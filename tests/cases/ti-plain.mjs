// A long name, no wide picture and no lettering: the poster stands in, and the name is written
import { part, parts, tidy } from './_title.mjs';

export default async (t) => {
  await t.see('Everything Everywhere All at Once');
  await t.see('Not in the library yet');
  await t.look('title');
  t.is([await parts(t, '.ti-top.plain'), await parts(t, '.ti-wide > img, .ti-logo'), await part(t, '.ti-say h1', 'e.className.trim()'), await part(t, '.ti-post img', 'e.naturalWidth > 100')], [1, 0, 'long', true], 'the poster stands in for the picture');
  await tidy(t);
  // The narrowest and the widest window, and nothing sticks out or gets cut off
  for (const [w, h] of [[390, 844], [3440, 1300]]) {
    await t.page.setViewportSize({ width: w, height: h }); await t.page.waitForTimeout(300); await tidy(t);
    t.is(await part(t, '.ti-say h1', "((a, b) => a.left >= b.left && a.right <= b.right && a.top >= b.top)(e.getBoundingClientRect(), e.closest('.ti-top').getBoundingClientRect())"), true, `the name is all there at ${w}`);
  }

  // Its narrow layout is for this page alone: a plain button on another page keeps its size
  await t.page.setViewportSize({ width: 390, height: 844 }); await t.go('discover'); await t.see('Popular now');
  t.is(await t.page.evaluate((s) => [...document.querySelector(s).querySelectorAll('.b.plain')].filter((e) => e.offsetHeight > 60).map((e) => e.innerText), t.scope), [], 'plain buttons that grew');
};
