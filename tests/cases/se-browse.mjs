// Before typing: what was looked for before, and genres
const FIELD = 'Search movies, series and people';
export default async (t) => {
  await t.see('Popular now');
  await t.see('Here, and you haven\'t seen them');
  await t.gone('Recent searches');
  for (const q of ['arrival', 'parasite']) {
    await t.type(FIELD, q);
    await t.see(q === 'arrival' ? 'Arrival' : 'Parasite');
    await t.page.locator(`${t.scope} [aria-label="${FIELD}"]`).focus(); await t.page.keyboard.press('Enter');
    await t.page.waitForTimeout(400);
  }
  await t.press('Clear the search');
  await t.see('Recent searches');
  await t.look('recent');
  await t.press('Remove parasite');
  await t.see('"parasite" was removed');
  await t.press('Undo');
  await t.press('Clear recent searches');
  await t.see('Recent searches cleared');
  await t.press('Undo');
  await t.press('arrival');
  await t.see('Sci-fi, Drama');
  await t.press('Clear the search');
  await t.press('Comedy');
  await t.see('best rated first');
  await t.look('comedy');
  await t.choose('Year', '2022');
  await t.see('2 titles, best rated first');
  await t.choose('Rating', '8 or better');
  await t.look('narrow');
  await t.press('Back');
  await t.see('Popular now');
};
