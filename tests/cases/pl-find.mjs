// A language that isn't here: movo looks for it while the film goes on, shows it by itself, and lends subtitles for one sentence
import { key, start, wake } from './_play.mjs';
const chosen = (t) => t.page.evaluate((s) => document.querySelector(s).querySelector('.wn-menu:not([hidden]) [role=radiogroup] [aria-checked=true]')?.textContent.trim(), t.scope);

export default async (t) => {
  if (t.real) { await start(t); await wake(t); await t.press('Subtitles'); }
  await t.see('English, describes sounds'); await t.see('Find German'); await t.see('Another language'); await t.look('subtitles');
  await t.press('Another language'); await t.see('Find French'); await t.see('Find Spanish');
  // The site in the test answers at once. A real one needs a moment, and what stands there meanwhile is looked at too: here it takes until that look is over
  let found; const looked = new Promise((ok) => { found = ok; });
  if (t.real) await t.page.route((u) => /\/api\/play\/[^/]+$/.test(u.pathname), async (r) => { if (r.request().method() === 'GET') await looked; await r.continue().catch(() => {}); });
  await t.press('Find German'); await t.see('Looking for German'); await t.see('You can go on watching meanwhile.'); await t.look('looking'); found();
  // It comes by itself, and is chosen
  await t.see('movo found them just now', 15000); await t.gone('Looking for German'); await t.comes(async () => (await chosen(t))?.startsWith('German'), true, 'German is chosen'); await t.look('found');

  // Without subtitles, going back brings them until the film is there again
  await t.press('None'); await t.comes(() => chosen(t), 'None', 'the subtitles'); await key(t, 's'); await t.gone('Find French');
  await key(t, 'ArrowLeft'); await t.see('10 seconds back, with subtitles');
  await key(t, 's'); await t.comes(() => chosen(t), 'None', 'the subtitles while they are lent'); await key(t, 'Escape'); await t.gone('Find French');
};
