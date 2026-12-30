// Subtitles in the first setup, right after Jellyfin: the languages, the account, the key, one test. Skip for now leaves it out, and the last page says so
export default async (t) => {
  await t.see('Should movo find subtitles?'); await t.see("It's free."); await t.see('You can turn it on later.');
  await t.look('step');
  await t.press('Skip for now'); await t.see('Do you want more scores?'); await t.press('Skip for now'); await t.press('Skip for now'); await t.press('Skip for now');
  await t.see('Still missing'); await t.see('No subtitles'); await t.see('There is only what comes inside a film');
  await t.look('left out');
  await t.press('No subtitles'); await t.see('Choose the languages you read');
  await t.press('German'); await t.press('German'); await t.press('More languages'); await t.see('Vietnamese');
  await t.look('languages');
  await t.press('Use these'); await t.see('Hungarian and English'); await t.press('I have an account');
  await t.see("movo doesn't bring its own key yet, so it needs one from you."); await t.look('key');
  await t.type('Key', 'a-wrong-key'); await t.press('Use this key'); await t.see('••••••••');
  await t.type('Name', 'home-movies'); await t.type('Password', 'wrong'); await t.press('Sign in'); await t.press('Try it');
  await t.see('The key is wrong', 9000); await t.look('wrong key');
  // The name and the password are still there, so only the key is asked for again
  await t.press('Change the key'); await t.type('Key', 'k7Qm2xV9tLpR4sYw8HnB3cZj6FdG1aTe'); await t.press('Use this key'); await t.see('••••••••1aTe'); await t.press('Try it');
  await t.see('The name or the password is wrong', 9000);
  await t.press('Change name or password'); await t.type('Password', 'longenough'); await t.press('Sign in'); await t.press('Try it');
  await t.see('movo finds subtitles now', 12000); await t.see('Hungarian and English, for every film and episode that arrives.'); await t.see('Everything works'); await t.see('A few every day, until all have them');
  await t.look('on');
  if (t.real) t.is((await t.api('GET', '/subtitles/settings')).old, false, 'the titles from before, while the step still asks');
  await t.press('Continue'); await t.see('Do you want more scores?');
  await t.press('Ready'); await t.see('Finds subtitles'); await t.see('Hungarian and English, made for each copy');
  await t.look('ready');
  if (t.real) { const s = await t.api('GET', '/subtitles/settings'); /* With the titles from before, the 20 of today may be used up a moment later */ t.is([['fine', 'usedUp'].includes(s.service), s.user, s.key, s.old, s.home], [true, 'home-movies', '••••••••1aTe', true, ['hu', 'en']], 'what the setup saved'); }
};
