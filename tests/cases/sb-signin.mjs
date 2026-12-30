// The password was changed at OpenSubtitles: a line under Needs you, a note in Settings, and the same short list to sign in again
export default async (t) => {
  await t.see("OpenSubtitles doesn't let movo in"); await t.see('4 titles wait for subtitles until you sign in again.');
  await t.look('overview');
  await t.go('settings'); await t.see('Something needs you'); await t.look('settings');
  await t.go('settings-subtitles'); await t.see('The password was probably changed there. 4 titles wait until you sign in again.'); await t.see("Doesn't let movo in");
  await t.look('page');
  await t.go('overview'); await t.press('Sign in again at OpenSubtitles');
  await t.see('movo keeps them on this server.'); await t.see('••••••••1aTe'); await t.look('sign in');
  await t.press('Not now'); await t.see('The password was probably changed there.'); await t.press('Sign in again');
  if (t.real) t.is(await t.page.evaluate(() => [...document.querySelectorAll('input')].map((e) => [e.type, e.value])), [['text', 'home-movies'], ['password', '']], 'what the fields hold');
  await t.type('Password', 'longenough'); await t.press('Sign in'); await t.press('Try it'); await t.see('movo goes on with what was waiting.', 12000);
  await t.look('go on');
  await t.press('Go on'); await t.see('movo is signed in again'); await t.see('used today');
  await t.go('overview'); await t.see('Jellyfin and OpenSubtitles'); await t.gone("OpenSubtitles doesn't let movo in");
};
