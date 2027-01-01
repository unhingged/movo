// Another sound, how even it is, other subtitles, their size, a smaller picture and the speed. movo keeps the languages and the step
import { key, plays, start, wake } from './_play.mjs';

const chosen = (t, group = 0) => t.page.evaluate(([s, g]) => { const all = [...document.querySelector(s).querySelectorAll('.wn-menu:not([hidden]) [role=radiogroup]')][g]; return all.querySelector('[aria-checked=true] b')?.innerText; }, [t.scope, group]);
const even = (t) => t.page.evaluate((s) => document.querySelector(s).querySelector('.wn-menu:not([hidden]) [aria-label="Even sound"] [aria-pressed=true]')?.innerText, t.scope);
export default async (t) => {
  if (t.real) { await start(t); await plays(t); await wake(t); await t.press('Sound'); }
  await t.see('Dolby TrueHD 5.1'); await t.see('Dolby Digital stereo, commentary');
  await t.look('sound');
  await t.press('Hungarian'); await t.comes(() => chosen(t), 'Hungarian', 'the sound');
  await t.see('Loud parts get quieter, voices get clearer.'); await t.comes(() => even(t), 'Off', 'even sound at first');
  await t.press('A lot'); await t.comes(() => even(t), 'A lot', 'even sound'); await t.comes(() => chosen(t), 'Hungarian', 'the sound after a step');
  await plays(t); await wake(t); if (await t.page.evaluate((s) => !document.querySelector(s).querySelector('.wn-menu:not([hidden])'), t.scope)) await t.press('Sound');
  await t.press('Subtitles'); await t.see('English, describes sounds'); await t.gone('Dolby TrueHD 5.1');
  await t.look('subtitles');
  await t.press('Hungarian'); await t.comes(() => chosen(t), 'Hungarian', 'the subtitles');
  await t.press('Large');
  // Half a second at a time, and back again
  await t.see('As they are'); await t.press('Later'); await t.press('Later'); await t.see('1 s later'); await t.press('Earlier'); await t.press('Earlier'); await t.press('Earlier'); await t.see('0.5 s earlier'); await t.press('Later'); await t.see('As they are');
  await t.press('None'); await t.gone('Large'); await t.gone('When they come');
  await t.press('Hungarian'); await t.see('Large');
  await key(t, 'Escape'); await t.gone('describes sounds');

  await wake(t); await t.press('Speed and picture');
  await t.see('4K, HDR10. 18.0 GB an hour'); await t.see('480p, for a bad line. 0.7 GB an hour');
  await t.look('picture and speed');
  await t.press('1.25');
  await t.press('Small 720p'); await t.gone('480p, for a bad line');
  await plays(t);
  await wake(t); await t.press('Speed and picture'); await t.see('Converted.');
  await key(t, 'Escape'); await wake(t); await t.press('Close');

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
  await wake(t); await t.press('Subtitles');
  await t.comes(() => chosen(t), 'Hungarian', 'the subtitles the next time');
  await wake(t); await t.press('Sound');
  await t.comes(() => even(t), 'A lot', 'even sound the next time'); await t.comes(() => chosen(t), 'Hungarian', 'the sound the next time');
};
