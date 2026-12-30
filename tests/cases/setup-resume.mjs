// The browser was closed at the indexers. The guide opens right there, and the steps before it are done
export default async (t) => {
  if (t.real) { await t.api('PUT', '/setup/place', { at: 'indexers', far: 'indexers', skipped: [] }); await t.page.reload(); }
  await t.see('Welcome back'); await t.see('You stopped at Indexers. Everything before it is saved.');
  await t.see('Where should movo look?');
  await t.look('back');
  await t.press('Skip for now');
  await t.see('What should do the downloading?'); await t.gone('Welcome back'); await t.see('Later');
  await t.press('Skip for now'); await t.see('Do you use Jellyfin?');
  await t.press('Indexers'); await t.see('Where should movo look?');
  await t.look('again');
  await t.press('Jellyfin'); await t.press('Skip for now'); await t.see('Should movo find subtitles?'); await t.press('Skip for now'); await t.see('Do you want more scores?'); await t.press('Skip for now'); await t.press('Skip for now');
  await t.see('Who else lives here?'); await t.press('Skip for now');
  await t.see('movo is ready to open'); await t.see('Takes requests'); await t.see('Nobody else is invited'); await t.see('No score from Rotten Tomatoes');
  await t.look('ready');
  await t.press('No download app'); await t.see('What should do the downloading?');
  if (t.real) { const s = await t.api('GET', '/setup'); t.is([s.at, s.far, s.skipped], ['clients', 'done', ['indexers', 'clients', 'player', 'subtitles', 'scores', 'messages', 'household']], 'where the guide is, on the server'); await t.page.reload(); await t.see('You stopped at Download app.'); }
  await t.press('Ready'); await t.press('Open movo');
  await t.see('Overview'); await t.gone('Works now');
  if (t.real) { t.is((await t.api('GET', '/me')).setupDone, true, 'setup is done'); await t.page.goto(`${t.at}/setup`); await t.see('movo is already set up'); }
};
