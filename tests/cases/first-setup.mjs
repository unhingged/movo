// An empty server becomes a working movo: account, the key for the movie database, folders, library, quality, indexer, download app, Jellyfin, subtitles, scores, messages, household. Nóra opens it at the end
import { stranger } from './_people.mjs';

export default async (t) => {
  await t.see('You can stop at any step and come back later.');
  await t.look('welcome');
  await t.press('Get started');
  await t.see('This is the owner\'s account. It stays on this computer, and there is nothing to confirm.');
  await t.look('account');
  await t.type('Your name', 'Nóra'); await t.type('Password', 'an invented phrase'); await t.type('Your email, if you like', 'nora@example.com');
  await t.press('Create account');
  await t.see('Where should movo look things up?');
  await t.look('tmdb');
  await t.type('Your key', 'f3a91c5e7b2d4860a1c9e4d75b8036f2'); await t.press('Check and continue');
  await t.see('Where are your movies and series?');
  if (t.real) t.is((await stranger(t, 'POST', '/setup/owner', { name: 'Second', password: 'another good one', email: null, serverName: 'Home', code: null })).refused, 'taken', 'a second owner');
  await t.look('folders');

  for (const [kind, n] of [['Movies', t.real ? 17 : 15], ['Series', 4]]) {
    await t.press('Add a folder'); await t.press('media'); await t.press(`${kind} ${n}`); await t.press('Use this folder');
    await t.see(`${kind} go to /media/${kind}`); await t.gone('Use this folder');
  }
  await t.press('Read my folders');
  await t.see('Reading your folders', 2000).catch(() => {});
  await t.see('Nothing in your folders was changed.', 20000);
  await t.press('Continue');
  await t.see('movo picks each download by this.'); await t.see('Good on a TV');
  await t.press('Best there is'); await t.press('Good on a TV');
  await t.press('Continue');

  await t.see('Without one, movo can\'t find anything new.');
  await t.look('indexers');
  await t.press('Add an indexer'); await t.press('Internet Archive'); await t.see('Open to everyone, so there is nothing to fill in.'); await t.press('Test and add');
  await t.see('Internet Archive works and is added', 10000);
  await t.press('Done'); await t.see('Try a search'); await t.press('Continue');

  await t.see('Without one, approved requests wait.');
  await t.look('clients');
  await t.press('Connect a download app'); await t.press('qBittorrent');
  await t.type('Address', 'http://192.168.1.20:8080'); await t.type('Name', 'admin'); await t.type('Password', 'an invented one'); await t.press('Test and continue');
  await t.see('Downloads will arrive', 15000);
  await t.press('Connect'); await t.see('qBittorrent is connected'); await t.see('Add SABnzbd'); await t.press('Continue');

  await t.see('Without it, you watch in movo.');
  await t.look('player');
  await t.press('Connect Jellyfin');
  await t.type('Address', 'http://192.168.1.20:8096'); await t.type('Name', 'Nóra'); await t.type('Password', 'an invented one'); await t.press('Test and continue');
  await t.see('Which libraries?', 15000);
  await t.press('Connect'); await t.see('Jellyfin is connected'); await t.see('Shows Movies and Series'); await t.press('Continue');

  await t.see('Should movo find subtitles?'); await t.look('subtitles'); await t.press('Skip for now');
  await t.see('Do you want more scores?');
  await t.look('scores');
  await t.press('Skip for now');

  await t.see('How should movo reach people?');
  await t.look('messages');
  await t.press('Skip for now');

  await t.see('Who else lives here?');
  await t.look('household');
  await t.press('Invite somebody'); await t.press('Create link'); await t.see('Share this link');
  if (t.real) {
    // In a container that is open at localhost no link leads to another device before somebody types the computer's address. The prototype has no such moment
    const field = "This computer's address at home"; await t.see('This only works on this computer');
    await t.type(field, 'localhost'); t.refused(422); await t.press('Use this address'); await t.see('On a phone, this address means the phone itself.', 9000);
    await t.type(field, 'movo.local'); t.refused(422); await t.press('Use this address'); await t.see("movo doesn't answer at this address.", 12000); await t.press('Use it anyway');
    await t.gone('This only works on this computer'); await t.see('http://movo.local:'); t.is((await t.api('GET', '/account/address')).address.replace(/:\d+$/, ''), 'http://movo.local', 'the address for every link');
  }
  await t.press('Done');
  await t.see('Invite for a member'); await t.see('Not used yet. It works for 7 days');
  await t.look('invited');
  await t.press('Continue');

  await t.see('Everything works'); await t.see('What\'s missing can wait. You can add it now, or later in Settings.');
  for (const line of ['and 4 series in the library', 'Finds and downloads new titles', '1 indexer, qBittorrent', 'Tells Jellyfin about new films', 'Backs itself up every night', 'No messages', 'No subtitles', 'No score from Rotten Tomatoes']) await t.see(line);
  await t.press('Open movo');
  await t.see('Everything answers'); await t.see('1 indexer, qBittorrent and Jellyfin');
  if (!t.real) return;
  const me = await t.api('GET', '/me'), setup = await t.api('GET', '/setup'), account = await t.api('GET', '/account');
  t.is([me.setupDone, me.person.name, me.person.role, account.person.email], [true, 'Nóra', 'owner', 'nora@example.com'], 'the owner');
  t.is(setup.skipped, ['subtitles', 'scores', 'messages'], 'what was skipped');
  t.is((await t.api('GET', '/library/folders')).map((f) => f.path).sort(), ['/media/Movies', '/media/Series'], 'the folders');
  t.is((await t.api('GET', '/indexers')).map((x) => x.name), ['Internet Archive'], 'the indexers');
  t.is((await t.api('GET', '/invites')).length, 1, 'the invites');
  await t.page.goto(`${t.at}/setup`); await t.see('movo is already set up');
};
