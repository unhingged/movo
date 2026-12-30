// Another sound, other subtitles, their size, a smaller picture and the speed. movo keeps the languages
import { plays, start, wake } from './_play.mjs';

const chosen = (t, group) => t.page.evaluate(([s, g]) => { const all = [...document.querySelector(s).querySelectorAll('.wp-panel [role=radiogroup]')][g]; return all.querySelector('[aria-checked=true] b')?.innerText; }, [t.scope, group]);
export default async (t) => {
  if (t.real) { await start(t); await plays(t); await t.press('Sound and subtitles'); }
  await t.see('Dolby TrueHD 5.1'); await t.see('Dolby Digital stereo, commentary'); await t.see('English, describes sounds');
  await t.look('sound and subtitles');
  await t.press('Hungarian'); await t.page.waitForTimeout(300); t.is(await chosen(t, 0), 'Hungarian', 'the sound');
  await t.press('Hungarian', { n: 1 }); await t.page.waitForTimeout(300); t.is(await chosen(t, 1), 'Hungarian', 'the subtitles');
  await t.press('Large');
  await t.press('None'); await t.gone('Large');
  await t.press('Hungarian', { n: 1 }); await t.see('Large');
  await t.press('Close'); await t.gone('describes sounds');

  await wake(t); await t.press('Picture and speed');
  await t.see('4K, HDR10. 18.0 GB an hour'); await t.see('480p, for a bad line. 0.7 GB an hour');
  await t.look('picture and speed');
  await t.press('1.25');
  await t.press('Small 720p'); await t.gone('480p, for a bad line');
  await plays(t);
  await wake(t); await t.press('Picture and speed'); await t.see('Converted.');
  await t.press('Close'); await wake(t); await t.press('Back');

  // The next time it begins with the same language
  await t.see('Your copy');
  // Some files have no list of their subtitles, and finding them takes as long as reading the film. The film doesn't wait for them
  let come;
  if (t.real) { const held = new Promise((f) => { come = f; }); await t.page.route('**/words/*.vtt*', async (r) => { await held; await r.continue().catch(() => {}); }); }
  await t.press('Carry on, 1 h 4');
  await plays(t);
  if (t.real) {
    come(); t.step = 'the subtitles come while it plays';
    const until = Date.now() + 9000, there = () => t.page.evaluate(() => [...document.querySelector('.wp video').textTracks].some((l) => l.label === 'Subtitles' && l.cues?.length > 0));
    while (!await there()) { if (Date.now() > until) throw new Error('they never came'); await t.page.waitForTimeout(150); }
  }
  await wake(t); await t.press('Sound and subtitles');
  await t.see('Dolby TrueHD 5.1'); t.is(await chosen(t, 1), 'Hungarian', 'the subtitles the next time');
};
