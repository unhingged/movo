// From the top of Discover to a title and back. The picture is the same one, so it stays
import { youtube } from '../../tools/youtube.mjs';
import { part, tidy } from './_title.mjs';

const PIC = '.me-wide.on > img, .ti-wide > img', LETTERS = '.me-logo > img, .ti-logo > img';
export default async (t) => {
  const name = () => part(t, PIC, 'e.naturalWidth ? e.src : ""'), wait = async (q) => { for (let i = 0; i < 60 && !(await part(t, q, 'e.naturalWidth > 0')); i++) await t.page.waitForTimeout(80); };
  await t.see('Coming soon'); await wait(PIC);
  const before = await name();
  t.is(before?.length > 5, true, 'a picture at the top of Discover');

  // With movements: the picture glides, and never fades. Everything is looked at in the first moments
  if (t.real) {
    // While a test answers for YouTube, the browser keeps no pictures and has to fetch this one a second time. Nobody's browser does that at home, so for this moment nothing is answered.
    // Nobody is asked either: cases.mjs lets its browser find only this computer
    const home = t.page.context(); if (!t.safari) await home.unrouteAll();
    await t.page.evaluate(() => { document.documentElement.dataset.motion = 'on'; });
    const seen = t.page.evaluate((q) => new Promise((done) => {
      // Its time begins when the picture is there: a slow computer needs a while for the press alone
      const said = []; let end = performance.now() + 10_000;
      // The old words are only there for 140 ms. A slow computer may not draw once in that time, so the page says when they come
      let left = false; const words = new MutationObserver(() => { left ||= !!document.querySelector('.ti-left'); }); words.observe(document.body, { childList: true, subtree: true });
      const look = () => { const i = document.querySelector('.ti-wide > img'); if (i) end = Math.min(end, performance.now() + 2500); if (i) said.push([i.naturalWidth > 0, +getComputedStyle(i).opacity, i.getAnimations().some((a) => a.effect.getKeyframes().some((k) => 'opacity' in k))]); if (said.length > 12 || performance.now() > end) { words.disconnect(); done({ said, left }); } else requestAnimationFrame(look); };
      look();
    }), PIC);
    await t.press('Read more');
    const { said: l, left } = await seen; if (!t.safari) t.youtube = await youtube(home);
    t.is([l.length > 5, l.every((x) => x[0] && x[1] === 1 && !x[2]), left], [true, true, true], 'the picture is there at once, never fades, and the old words leave over it');
  } else await t.press('Read more');
  await t.see('More like this'); await t.see("What you'd get"); await t.page.waitForTimeout(700); await wait(LETTERS);
  t.is(await name(), before, 'the picture on the page of the title');
  await t.look('title'); await tidy(t);
  await t.press('Back');
  await t.see('Coming soon'); await wait(PIC);
  t.is(await name(), before, 'the picture after Back');
  await t.look('back');

  // Without movements nothing moves at all
  if (!t.real) return;
  await t.page.emulateMedia({ reducedMotion: 'reduce' });
  await t.page.evaluate(() => { delete document.documentElement.dataset.motion; });
  await t.page.reload(); await t.see('Coming soon'); await wait(PIC);
  const moves = t.page.evaluate(() => new Promise((done) => {
    const all = new Set(), end = performance.now() + 1200;
    const look = () => { for (const a of document.getAnimations()) { const e = a.effect, s = e?.getTiming(); if (e?.target?.closest('.ti-top, .me-lead, .mo-fx') && s.duration > 1 && e.getKeyframes().some((k) => 'transform' in k || 'translate' in k || 'scale' in k)) all.add(e.target.className || e.target.tagName); } if (performance.now() > end) done([...all]); else requestAnimationFrame(look); };
    look();
  }));
  await t.press('Read more');
  t.is(await moves, [], 'what moves for somebody who wants no movement');
  await t.see('More like this');
};
