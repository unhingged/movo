// A typing mistake finds it, movo says so, and the exact words are one press away
const FIELD = 'Search movies, series and people';
export default async (t) => {
  await t.type(FIELD, 'interstelar');
  await t.see('Showing results for Interstellar.');
  await t.see('Sci-fi, Drama');
  await t.look('mistake');
  await t.press('Search for "interstelar" instead');
  await t.see('Nothing matches "interstelar"');
  await t.see('The nearest titles');
  await t.look('exact');
  await t.press('Try other spellings');
  await t.see('Showing results for Interstellar.');
  // Without the accents, in Hungarian, with the season
  await t.type(FIELD, 'különvalas s2');
  await t.see('Also called Különválás');
  await t.press('Severance');
  await t.see('Season 2');
  await t.press('Back');
  await t.see('Also called Különválás');
  // The year chooses between two of the same name, and a pasted link needs no words
  await t.type(FIELD, 'dune 2021');
  await t.see('Movie 2021');
  await t.type(FIELD, 'https://www.themoviedb.org/movie/438631-dune?language=hu');
  await t.see('1 title');
  await t.see('Dune');
  await t.look('link');
  if (t.real) {
    // Every question says what was typed, and none of them comes with every letter
    const asked = []; t.page.on('request', (r) => { if (r.url().includes('/discover/search')) asked.push(decodeURIComponent(new URL(r.url()).searchParams.get('q'))); });
    // movo asks after a pause of 260 ms. A busy computer can pause that long in the middle of a word, and then the question is right: so this one counts only when nothing paused
    await t.page.evaluate((name) => { const all = window.movoTyped = []; document.querySelector(`[aria-label="${name}"]`).addEventListener('input', () => all.push(performance.now())); }, FIELD);
    for (const [word, title] of [['paddington', 'Paddington 2'], ['interstellar', 'Interstellar'], ['whiplash', 'Whiplash'], ['arrival', 'Arrival']]) {
      await t.page.locator(`[aria-label="${FIELD}"]`).fill(''); await t.page.waitForTimeout(300); asked.length = 0; await t.page.evaluate(() => { window.movoTyped.length = 0; });
      await t.page.keyboard.type(word, { delay: 40 });
      await t.see(title);
      await t.page.waitForTimeout(600);
      const pause = await t.page.evaluate(() => Math.max(...window.movoTyped.slice(1).map((x, i) => x - window.movoTyped[i])));
      if (pause > 200 && word !== 'arrival') continue;
      t.is(asked, [word], 'questions to movo'); break;
    }

    // What was typed goes into the address after a pause. Whoever presses something within it still gets there, also when the other page takes a moment to load
    await t.page.route('**/assets/*.js', async (r) => { await t.page.waitForTimeout(700); await r.continue().catch(() => {}); });
    for (const [page, field, to] of [['search', FIELD, '/people'], ['library', 'Find in the library', '/indexers']]) {
      await t.go(page); const at = t.page.locator(`[aria-label="${field}"]`), link = await t.page.locator(`.side a[href="${to}"]`).boundingBox();
      await at.fill('du'); await t.page.waitForTimeout(400); await at.press('End'); await t.page.keyboard.type('n'); await t.page.mouse.click(link.x + 30, link.y + link.height / 2);
      await t.page.waitForTimeout(900); await t.comes(() => new URL(t.page.url()).pathname, to, `where a press leads right after typing in "${field}"`);
    }
  }
};
