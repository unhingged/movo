// The languages: for the home, and for each person under Account. The last one stays
export default async (t) => {
  if (t.real) await t.press('Languages');
  await t.see('Languages at home'); await t.see('Skip what the film speaks'); await t.see('German, for what they ask for');
  await t.look('home');
  await t.press('English'); await t.look('one left');
  if (t.real) t.is(await t.page.evaluate(() => [...document.querySelectorAll('.sb-chips [aria-pressed=true]')].map((e) => [e.textContent, e.disabled])), [['Hungarian', true]], 'the last language');
  await t.press('More languages'); await t.press('Polish'); await t.press('English');
  await t.look('three');
  await t.press('Polish'); await t.press('Describe sounds');
  if (t.real) { await t.page.waitForTimeout(400); const s = await t.api('GET', '/subtitles/settings'); t.is([s.home, s.skip, s.foreign, s.sounds], [['hu', 'en'], true, true, true], 'what is saved'); }
  await t.press('Done'); await t.see('Hungarian and English for everything');
  // Everybody chooses what they read themselves, also somebody who only watches
  for (const [who, name] of [['aron', 'Áron'], ['mate', 'Máté']]) {
    await t.as(who, 'library'); await t.press(name); await t.see('What I read'); await t.press('What I read');
    await t.see('The home gets Hungarian and English anyway.'); if (who === 'mate') await t.gone('movo gets these for everything you ask for.'); else await t.see('movo gets these for everything you ask for.');
    // The home has sounds described since a moment ago, and with that everybody who hasn't chosen yet
    await t.press('German'); await t.press('Describe sounds for me'); await t.see('Same as the home');
    await t.look(`${who} reads`);
    if (t.real) { let m; for (let i = 0; i < 20 && m?.sounds !== false; i++) { await t.page.waitForTimeout(150); m = await t.api('GET', '/subtitles/mine'); } t.is([m.languages, m.sounds, m.same], [['hu', 'en', 'de'], false, false], `what ${who} reads`); }
    await t.press('Same as the home'); await t.see('You get what the home gets'); await t.gone('Same as the home'); await t.press('Undo'); await t.see('Same as the home'); await t.press('Same as the home'); await t.gone('Same as the home'); await t.press('Done');
  }
};
