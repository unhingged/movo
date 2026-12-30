// Subtitles, set up later in Settings: the free account, the key for movo, a wrong password, the right one, and the titles from before
export default async (t) => {
  await t.see('Subtitles, by themselves'); await t.see('One is enough for the whole home. If somebody here already has one, use that.');
  await t.look('start');
  await t.press('I have an account'); await t.see('Sign in on their page for keys, which they call API Consumers, make one with the name movo, and paste it here.');
  if (t.real) t.is(await t.page.getByRole('link', { name: 'Open the page for keys' }).getAttribute('href'), 'https://www.opensubtitles.com/en/consumers', 'where the key is made');
  await t.type('Key', 'Api-Key: k7Qm2xV9tLpR4sYw8HnB3cZj6FdG1aTe'); await t.press('Use this key'); await t.see('A key is one word without spaces. Copy only the key, not the whole line.');
  await t.look('not a key');
  await t.type('Key', 'k7Qm2xV9tLpR4sYw8HnB3cZj6FdG1aTe'); await t.gone('A key is one word without spaces.'); await t.press('Use this key'); await t.see('••••••••1aTe'); await t.see('movo keeps them on this server.');
  await t.look('sign in');
  await t.type('Name', 'home-movies'); await t.type('Password', 'wrong'); await t.press('Sign in');
  await t.see("movo goes through it once. It doesn't take any subtitles yet."); await t.see('As home-movies');
  await t.look('try');
  await t.press('Try it'); await t.see('The name or the password is wrong', 9000); await t.see('The key is right'); await t.see("OpenSubtitles doesn't accept them. Try both on its own page first."); await t.gone('How many you get a day');
  await t.look('wrong');
  await t.press('Change name or password'); await t.see('With the name and password you use at OpenSubtitles.');
  // The password is gone from the page, the name stays
  if (t.real) t.is(await t.page.evaluate(() => [...document.querySelectorAll('input')].map((e) => [e.type, e.value])), [['text', 'home-movies'], ['password', '']], 'what the fields hold after a wrong password');
  await t.type('Password', 'longenough'); await t.press('Sign in'); await t.press('Try it');
  await t.see('movo gets Hungarian and English for everything new. You can change the languages any time.', 12000); await t.see('Everything works');
  await t.see('Also for the 8 titles without any'); await t.see('Films from before movo, too');
  await t.look('ready');
  // On the page it is on from the start. movo only hears of it with the last button
  const old = async () => (await t.api('GET', '/subtitles/settings')).old;
  if (t.real) t.is(await old(), false, 'the titles from before, while the page still asks');
  await t.press('Also for the titles you already have'); await t.press('Switch on');
  await t.see('movo looks for subtitles from now on'); await t.see('Nothing is waiting'); await t.see('movo leaves the titles from before alone'); await t.see('They were here before movo looked for subtitles');
  if (t.real) t.is(await old(), false, 'the titles from before, switched off');
  await t.look('off for the old ones');
  await t.press('Also for the 8 titles without any'); await t.see('Looking through what you have');
  await t.gone('Looking through what you have', 20000); await t.see('Nothing is missing');
  await t.look('done');
  if (t.real) {
    const s = await t.api('GET', '/subtitles/settings'); t.is([s.service, s.old, s.oldCount, s.waiting], ['fine', true, 0, 0], 'the settings at the end');
    const said = [await t.page.content(), JSON.stringify(s)]; t.is(['longenough', 'k7Qm2xV9'].map((x) => said.some((y) => y.includes(x))), [false, false], 'the password or the key on the page or in the answer');
  }
};
