// Settings, Subtitles: what can be set and nothing else, the day's count, disconnecting with a way back, and who may see any of it
export default async (t) => {
  await t.see('Hungarian and English for everything. Lili reads something else'); await t.see('6 of 20 used today'); await t.see('3 titles wait for subtitles'); await t.see('movo looks for them by itself');
  await t.see('Whiplash, 2 h ago'); await t.see('Subtitles provided by OpenSubtitles.com');
  await t.look('page');
  await t.press('OpenSubtitles');
  await t.see('14 left today'); await t.see('6 of 20 are used. movo counts along and never asks for more.'); await t.see('home-movies');
  await t.look('site');
  await t.press('Disconnect'); await t.see('Subtitles that are here stay. movo stops looking for new ones.');
  await t.look('ask');
  await t.press('Disconnect', { n: 0 }); await t.see('OpenSubtitles is disconnected'); await t.see('Subtitles, by themselves');
  await t.look('off');
  await t.press('Undo'); await t.see('6 of 20 used today');
  await t.press('3 titles wait for subtitles'); await t.see('Before Sunrise'); await t.see('No Hungarian yet');
  await t.go('settings'); await t.see('Hungarian and English');
  await t.look('settings');
  if (t.real) {
    const mine = await t.api('GET', '/subtitles/settings'); t.is([mine.service, mine.user, 'password' in mine, JSON.stringify(mine).includes('longenough')], ['fine', 'home-movies', false, false], 'what the page gets to know about the sign-in');
    // Everybody else sees none of it, and the server says no as well
    for (const who of ['aron', 'mate']) {
      await t.as(who, 'library'); await t.see('Discover'); await t.gone('Settings');
      for (const to of ['/settings', '/needs', '/history?skip=0&take=5']) { t.refused(403); t.is((await t.page.evaluate((p) => fetch(`/api/subtitles${p}`).then((r) => r.status), to)), 403, `${who} asks for ${to}`); }
      await t.page.goto(`${t.at}/settings/subtitles`); await t.see('This page is for people who run movo'); await t.gone('home-movies'); await t.gone('used today');
      // The next one signs in without this page, which would still be connecting with cookies that are gone
      await t.page.goto('about:blank');
    }
  }
};
