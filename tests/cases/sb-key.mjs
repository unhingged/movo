// OpenSubtitles doesn't accept the key any more: a line under Needs you, a note in Settings, and the list that begins with another key
export default async (t) => {
  await t.see("OpenSubtitles doesn't accept the key"); await t.see('movo needs another one from their page. 4 titles wait until then.'); await t.see("Doesn't accept the key");
  await t.look('page');
  await t.go('overview'); await t.see('4 titles wait for subtitles until movo has another one.');
  await t.look('overview');
  await t.press('Change the key for OpenSubtitles'); await t.see('Open the page for keys'); await t.gone('••••••••1aTe');
  await t.look('another key');
  await t.type('Key', 'another-key-of-this-home-9c21'); await t.press('Use this key'); await t.see('••••••••9c21');
  // The name is still there. movo never shows a password again, so that is typed once more
  if (t.real) t.is(await t.page.evaluate(() => [...document.querySelectorAll('input')].map((e) => [e.type, e.value])), [['text', 'home-movies'], ['password', '']], 'what the fields hold');
  await t.type('Password', 'longenough'); await t.press('Sign in'); await t.press('Try it'); await t.see('movo goes on with what was waiting.', 12000);
  await t.look('go on');
  await t.press('Go on'); await t.see('movo is signed in again'); await t.see('used today');
  if (t.real) { const s = await t.api('GET', '/subtitles/settings'); t.is([s.keyRefused, s.key], [false, '••••••••9c21'], 'the key movo has now'); }
  await t.go('overview'); await t.see('Jellyfin and OpenSubtitles'); await t.gone("OpenSubtitles doesn't accept the key");
};
