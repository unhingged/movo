/* Every feature family and what it can do. One row: [text, when, why it is here (optional)].
   when: a = first release, b = 1.0, c = later, n = not doing. A third item marks a row the brief
   does not have, or one it places elsewhere. The owner's changes live in localStorage until they are copied out.
   They are saved by family id and row number, so add rows at the end of a family and never reorder or delete one. */
window.MovoFeatures = [
  { id: 'discover', name: 'Discover', rep: 'Seerr', what: 'Find any movie or series, whether you have it or not.', caps: [
    ['Search with posters, cast, ratings and trailers', 'a'],
    ['Rows for trending, popular and coming soon', 'a'],
    ['Filter by genre, year, rating, language and streaming service', 'a'],
    ['Every title says where it stands: here, asked for, downloading, missing', 'a'],
    ['A page per title that says first if you can watch it, then what you would get and how soon', 'a', 'Asked for on 27 December.'],
    ['Every episode with its name, picture and date, and one mark each: here, missing, not out yet', 'a', 'Same.'],
    ['Release calendar for what you follow', 'b'],
    ['Suggestions based on what you already have', 'c'],
    ['Lists that add titles by themselves, from Trakt, IMDb or a filter', 'c', 'Added. Cinephage has it.'] ] },
  { id: 'requests', name: 'Requests', rep: 'Seerr', what: 'The household asks, you say yes, and everyone sees where it is.', caps: [
    ['Ask for a movie, chosen seasons or a whole series', 'a'],
    ['Approve or decline, with a reason', 'a'],
    ['Skip approval for people you trust', 'a'],
    ['A limit per person, per week or month', 'a'],
    ['Two people asking for the same title share one request', 'a'],
    ['Follow a request from asked to ready to watch', 'a'],
    ['Change a request before you approve it: seasons, quality, language, when to start', 'a', 'Asked for on 27 December.'],
    ['Choose the release yourself, paste a link, or use a file you already have', 'a', 'Same. The three designs show it in different ways.'],
    ['Ask the person a yes or no question, and a yes changes the request', 'b', 'Added.'],
    ['Ask for a single episode', 'b', 'Added. 76 votes on Seerr.'],
    ['Ask to have something removed', 'b', 'Added. 99 votes on Seerr.'],
    ['Report a problem: wrong language, bad sound, missing subtitles', 'b', 'Added. HolyArrs has it.'] ] },
  { id: 'current', name: 'Moving in', rep: 'nothing. movo needs none of the old apps', what: 'Start from the media folders you have. No other app needed.', caps: [
    ['Send approved requests to Radarr and Sonarr', 'n', 'Decided 27 December: movo is completely new and does the work itself.'],
    ['Show the queue of Radarr and Sonarr', 'n', 'Same decision. movo has its own queue.'],
    ['Bring over titles and settings once, for people leaving Radarr and Sonarr', 'c', 'Your call. It would read their data one time and never connect again. The brief has it after 1.0.'],
    ['Bring over people and requests once, for people leaving Seerr', 'c', 'Added. Your call, for the same reason.'],
    ['Bring over indexers from Prowlarr', 'n', 'movo has its own indexers, so they are added once in setup.'],
    ['Answer like Radarr and Sonarr, so Bazarr, Ruddarr and nzb360 keep working', 'n', 'The brief rules it out too. HolyArrs and Cinephage have it. movo has its own phone app instead.'],
    ['Understand the folders and file names you have, whichever app made them', 'a', 'Added. Nothing has to be moved or renamed to start.'] ] },
  { id: 'library', name: 'Library', rep: 'Radarr, Sonarr', what: 'Knows every file you have and what is missing.', caps: [
    ['Scan your folders without changing a single file', 'a'],
    ['Match files to titles, and ask you about the unclear ones', 'a'],
    ['Show missing movies, seasons and episodes', 'a'],
    ['Keep a 4K and a 1080p copy of the same title', 'b', 'Added. The most wanted feature on Sonarr (115 votes) and Radarr (72).'],
    ['Several folders, such as Kids or Anime', 'a', 'Moved up on 27 December. Tags decide which folder a title goes to.'],
    ['Rename files to your pattern, with a preview', 'b'],
    ['Choose which of a title\'s names to show, such as the original or the local one', 'b', 'Added. 68 votes on Radarr.'],
    ['Find duplicates and files that match nothing', 'c', 'Added.'],
    ['Music, books and comics', 'n', 'Left to Lidarr, HolyArrs and Cinephage.'] ] },
  { id: 'quality', name: 'Quality', rep: 'Radarr, Sonarr, Recyclarr', what: 'You say what good looks like, movo picks the release.', caps: [
    ['A target quality and language per folder or per title', 'a'],
    ['Ready-made choices: Small files, Good on a TV, Best there is', 'a', 'Added. So nobody has to learn custom formats.'],
    ['Score releases by codec, HDR, sound, group and size', 'b'],
    ['Say why a release was picked or refused', 'a', 'Added.'],
    ['Upgrade when something better appears, and stop at your target', 'b'],
    ['Import profiles from TRaSH Guides', 'c', 'Added.'] ] },
  { id: 'search', name: 'Search and follow', rep: 'Radarr, Sonarr', what: 'Gets new releases by itself and tries again when one fails.', caps: [
    ['Follow a movie and get it when it is out', 'a'],
    ['Follow a series and get each new episode', 'a'],
    ['Search by hand and pick the release yourself', 'a'],
    ['Search for everything missing, slowly enough that indexers accept it', 'b'],
    ['Never take the same release twice', 'a'],
    ['Replace a download that stalls or fails', 'a', 'Added. 50 votes on Sonarr, 29 on Radarr.'],
    ['Wait a few hours for a better release', 'c', 'Added.'] ] },
  { id: 'indexers', name: 'Indexers', rep: 'Prowlarr', what: 'One place for every search source.', caps: [
    ['Add any Torznab or Newznab indexer', 'a'],
    ['Use a Prowlarr or Jackett that is already running', 'n', 'Decided 27 December: no connection to those apps.'],
    ['Test each one, and show its health and limits', 'a'],
    ['One list of results, duplicates merged', 'a'],
    ['Pause an indexer that is down or over its limit', 'a'],
    ['Built-in definitions for hundreds of sites', 'c', 'Added. Each one has to be written and kept working by us, because sites change.'],
    ['A small starter set of sites that movo knows by itself, nCore first', 'a', 'A site without Torznab or Newznab only works once we have written a file for it.'],
    ['Sites that want a name and password, a key, a cookie or a two-step code', 'a', 'Added. Each with numbered steps.'],
    ['RSS feeds', 'a', 'Added.'],
    ['A site file that anyone can write and share', 'a', 'Added. A public list in the unhingged org, updated without a new version of movo.'],
    ['Every site on the public list of the Prowlarr project', 'a', 'Decided 28 December: movo reads its public site files, and nothing else from it.'],
    ['Order, daily limits and sharing rules per site', 'a', 'Added.'],
    ['Follow a site to its new address', 'a', 'Added.'],
    ['A proxy per site', 'b', 'Added.'],
    ['A helper for sites that check for a real browser', 'b', 'Added. 57 sites need it. Until then a cookie from your browser works.'],
    ['Numbers per site: searches, found and taken', 'b', 'Added.'] ] },
  { id: 'downloads', name: 'Downloads', rep: 'the queue pages of Radarr and Sonarr', what: 'Drives your download client and shows it live.', caps: [
    ['qBittorrent and SABnzbd', 'a'],
    ['Live queue with progress, speed and time left', 'a'],
    ['Pause, remove and retry', 'a'],
    ['Translate folder names between Windows and containers', 'a'],
    ['Transmission, Deluge and NZBGet', 'c'],
    ['A download client of our own', 'n', 'A non-goal in the brief.'],
    ['Debrid services', 'n', 'Added. 28 votes on HolyArrs, so worth a second look after 1.0.'],
    ['Tag every download by itself: kind, quality, language', 'a', 'Asked for on 27 December.'],
    ['Pick up torrents somebody added by hand', 'b', 'Added.'] ] },
  { id: 'import', name: 'Import and files', rep: 'Radarr, Sonarr, Unpackerr', what: 'Moves finished downloads into place without losing anything.', caps: [
    ['Hardlink when the disk allows it, a checked copy when it doesn\'t', 'a'],
    ['Carry on after a restart or a power cut', 'a'],
    ['Keep seeding to your limit, then clean up', 'b'],
    ['Unpack archives', 'b', 'Added.'],
    ['Recycle bin before anything is really deleted', 'b', 'Added.'],
    ['Delete a movie and its torrent together', 'b', 'Added. 60 votes on Radarr.'],
    ['Name files and folders so Jellyfin finds them', 'a', 'Added. One fixed pattern first. Your own pattern comes with 1.0.'],
    ['A temporary folder for unfinished downloads', 'a', 'Asked for on 27 December.'],
    ['Link, copy or move when it\'s finished, chosen for you or by you', 'a', 'Asked for on 27 December.'],
    ['Tags decide the folder', 'a', 'Asked for on 27 December.'],
    ['Ask you to check what movo isn\'t sure about', 'a', 'Asked for on 27 December.'],
    ['Put right something that was filed wrongly', 'a', 'Added.'] ] },
  { id: 'playing', name: 'Playing', rep: 'nothing, a player you have may stay', what: 'Plays films and series itself, and tells Jellyfin about new ones if you have it.', caps: [
    ['Connect Jellyfin', 'a'],
    ['Open in Jellyfin, behind the three dots, for homes that have it', 'a'],
    ['Tell Jellyfin when a new file lands', 'a'],
    ['Connect Plex', 'b', 'The brief has this after 1.0. Seerr and every rival supports it.'],
    ['Connect Emby', 'c'],
    ['Watched marks from your player', 'c', 'Added.'],
    ['Play films and series in the browser, with sound, subtitles and your place in them', 'a', 'Asked for on 29 December.'] ] },
  { id: 'people', name: 'People', rep: 'Seerr', what: 'Everyone has an account that can do exactly what it should.', caps: [
    ['Owner, admin, member and viewer', 'a'],
    ['Invite with a link or a QR code', 'a'],
    ['Sign in with a Jellyfin account', 'a', 'Added. Seerr users expect it.'],
    ['See and end sessions on any device', 'a'],
    ['Age limits for children', 'b', 'Added. 41 votes on Seerr, HolyArrs has it.'],
    ['Single sign-on with your own provider', 'b', 'Added. 294 votes, the most wanted on Seerr.'],
    ['Passkeys and two-step sign-in', 'b', 'Added.'],
    ['A record of who approved, changed or deleted what', 'b'],
    ['Choose a new password by email, or with a link from the owner', 'a', 'Asked for on 27 December.'],
    ['Delete your own account', 'a', 'Added. Apple requires it in the app.'] ] },
  { id: 'phone', name: 'Phone app', rep: 'Ruddarr, Pocket, nzb360', what: 'One app for iPhone and Android, for the household and for you.', caps: [
    ['Pair by scanning a QR code', 'a'],
    ['Discover, ask and follow requests', 'a'],
    ['Approve from the notification', 'a'],
    ['A notification when it is ready to watch', 'a'],
    ['Queue, search by hand and fixes for admins', 'b'],
    ['Layouts for iPad and tablets', 'b'],
    ['Several servers in one app', 'b', 'Added.'],
    ['Widgets and a Live Activity for downloads', 'c', 'Added.'],
    ['An app for Apple TV or Android TV', 'n', 'A non-goal in the brief.'],
    ['Make an account from an invite', 'a', 'Asked for on 27 December.'],
    ['Sign in with a name and password or a Jellyfin account', 'a', 'Added.'],
    ['Check a download movo isn\'t sure about', 'a', 'Added.'] ] },
  { id: 'alerts', name: 'Alerts and activity', rep: 'Notifiarr', what: 'Says what happened, why, and what to do about it.', caps: [
    ['Errors that say what to do next', 'a'],
    ['Each person picks what reaches them', 'a'],
    ['A timeline per title, from request to file', 'b'],
    ['Discord, Telegram and webhooks', 'b'],
    ['Email through your own Resend account', 'a', 'Asked for on 27 December. It needs a domain you own.'],
    ['Email through any mail server', 'b', 'Added. For people without a domain.'],
    ['Your own ntfy server', 'b', 'Added. Notifications with nothing of Expo\'s in between.'] ] },
  { id: 'setup', name: 'Setup and care', rep: 'compose files and wikis', what: 'From download to working without a terminal, and safe to update.', caps: [
    ['A setup guide you can leave and come back to', 'a'],
    ['Checks folders, free space and permissions as you pick them', 'a'],
    ['A health page in plain words', 'a'],
    ['Backup and restore', 'a'],
    ['A guide to safe access from outside, with Tailscale or a proxy', 'a'],
    ['Update from the app, and go back if it fails', 'b'],
    ['Install Jellyfin and a download client along with movo', 'c'],
    ['Numbered steps for every outside service, with a place to paste each value', 'a', 'Asked for on 27 December.'] ] },
  { id: 'subtitles', name: 'Subtitles', rep: 'Bazarr', what: 'Finds the languages your household reads.', caps: [
    ['Show which subtitles are missing', 'a', 'Asked for on 28 December.'],
    ['Find and download them by itself', 'a', 'Asked for on 28 December. HolyArrs and Cinephage have this today. Bazarr needs Radarr or Sonarr, so it can\'t fill the gap.'],
    ['Fix subtitles that are out of step', 'a', 'Added. Asked for on 28 December.'] ] },
  { id: 'upkeep', name: 'Upkeep', rep: 'Maintainerr', what: 'Keeps the disk from filling up.', caps: [
    ['Suggest what to remove: never watched, too large', 'c', 'Added.'],
    ['Let people keep something before it goes', 'c', 'Added.'],
    ['Never remove anything without a rule you switched on', 'c', 'Added.'] ] },
];
(function () {
  const F = window.MovoFeatures, KEY = 'movo-features-v1', W = { a: 'First release', b: '1.0', c: 'Later', n: 'Not doing' };
  let mine = {}; try { mine = JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { /* private window */ }
  mine.when = mine.when || {}; mine.note = mine.note || {};
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(mine)); } catch (e) { /* same */ } };
  const key = (f, i) => `${f.id}.${i}`, at = (f, i) => mine.when[key(f, i)] || f.caps[i][1];
  const all = () => F.flatMap((f) => f.caps.map((c, i) => at(f, i)));
  const count = (w) => all().filter((x) => x === w).length;
  const changes = () => Object.keys(mine.when).length + Object.values(mine.note).filter((n) => n.trim()).length;
  window.MovoCount = { families: F.length, caps: F.reduce((n, f) => n + f.caps.length, 0), of: count };
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-feat]').forEach((el) => { const k = el.dataset.feat; el.textContent = k === 'families' ? F.length : k === 'caps' ? window.MovoCount.caps : F.reduce((n, f) => n + f.caps.filter((c) => c[1] === k).length, 0); });
    const root = document.getElementById('families'); if (!root) return;
    const bar = document.querySelector('.bar'), out = document.querySelector('.out'); let show = '';
    root.innerHTML = `<div class="heads" aria-hidden="true"><span>Family</span><span>What it does</span><span class="tally">${Object.values(W).map((w) => `<span>${w}</span>`).join('')}</span></div>` + F.map((f) => `<details class="fam" id="${f.id}"><summary><h3>${f.name}</h3><span class="what">${f.what}</span><span class="tally"></span></summary><div class="in"><p class="rep">Takes the place of ${f.rep}.</p>${f.caps.map((c, i) => `<div class="cap" data-k="${key(f, i)}"><div class="t"><span>${c[0]}</span>${c[2] ? `<small>${c[2]}</small>` : ''}</div><fieldset class="seg" aria-label="${c[0].replace(/"/g, '&quot;')}">${Object.keys(W).map((w) => `<label class="p-${w}"><input type="radio" name="${key(f, i)}" value="${w}">${W[w]}</label>`).join('')}</fieldset></div>`).join('')}<textarea rows="2" data-note="${f.id}" aria-label="Note on ${f.name}" placeholder="Anything to add or change in ${f.name}?"></textarea></div></details>`).join('');
    root.querySelectorAll('textarea').forEach((t) => { t.value = mine.note[t.dataset.note] || ''; });
    const paint = () => {
      F.forEach((f) => {
        const box = document.getElementById(f.id); let hits = 0;
        f.caps.forEach((c, i) => { const row = box.querySelector(`[data-k="${key(f, i)}"]`), w = at(f, i); row.querySelector(`input[value="${w}"]`).checked = true; row.classList.toggle('off', w === 'n'); row.classList.toggle('moved', w !== c[1]); row.hidden = !!show && w !== show; if (!row.hidden) hits++; });
        box.hidden = !hits; const n = (w) => f.caps.filter((c, i) => at(f, i) === w).length;
        box.querySelector('.tally').innerHTML = Object.keys(W).map((w) => `<span class="p-${w}${n(w) ? '' : ' none'}"><i>${W[w]}: </i>${n(w)}</span>`).join('');
      });
      bar.querySelectorAll('[data-show]').forEach((b) => { b.setAttribute('aria-pressed', b.dataset.show === show); b.querySelector('small').textContent = b.dataset.show ? count(b.dataset.show) : all().length; });
      const n = changes(), copy = document.getElementById('copy'); copy.disabled = !n; copy.textContent = n ? `Copy my changes (${n})` : 'No changes yet'; document.getElementById('reset').hidden = !n;
    };
    const text = () => { const L = ['My changes to movo\'s features board:']; F.forEach((f) => { f.caps.forEach((c, i) => { if (at(f, i) !== c[1]) L.push(`- ${f.name}: "${c[0]}" from ${W[c[1]]} to ${W[at(f, i)]}`); }); const n = (mine.note[f.id] || '').trim(); if (n) L.push(`- Note on ${f.name}: ${n}`); }); return L.join('\n'); };
    root.addEventListener('change', (e) => { if (e.target.type !== 'radio') return; const k = e.target.name, [id, i] = k.split('.'), base = F.find((f) => f.id === id).caps[i][1]; if (e.target.value === base) delete mine.when[k]; else mine.when[k] = e.target.value; save(); paint(); });
    root.addEventListener('input', (e) => { if (!e.target.dataset.note) return; mine.note[e.target.dataset.note] = e.target.value; save(); paint(); });
    bar.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return;
      if ('show' in b.dataset) { show = b.dataset.show; paint(); root.querySelectorAll('.fam').forEach((d) => { d.open = !!show; }); }
      if (b.id === 'fold') { const o = ![...root.querySelectorAll('.fam')].some((d) => d.open); root.querySelectorAll('.fam').forEach((d) => { d.open = o; }); }
      if (b.id === 'reset') { mine = { when: {}, note: {} }; save(); root.querySelectorAll('textarea').forEach((t) => { t.value = ''; }); out.hidden = true; paint(); }
      if (b.id === 'copy') { const t = text(), a = out.querySelector('textarea'), p = out.querySelector('p'); a.value = t; a.rows = Math.min(14, t.split('\n').length + 1); out.hidden = false; p.textContent = 'Paste this to Claude:'; a.select(); if (navigator.clipboard) navigator.clipboard.writeText(t).then(() => { p.textContent = 'Copied. Paste it to Claude.'; }, () => {}); }
      document.getElementById('fold').textContent = [...root.querySelectorAll('.fam')].some((d) => d.open) ? 'Close all' : 'Open all';
    });
    root.addEventListener('toggle', () => { document.getElementById('fold').textContent = [...root.querySelectorAll('.fam')].some((d) => d.open) ? 'Close all' : 'Open all'; }, true);
    const jump = () => { const h = document.getElementById(location.hash.slice(1)); if (h && h.matches('.fam')) { h.hidden = false; h.open = true; h.scrollIntoView(); } };
    paint(); jump(); addEventListener('hashchange', jump);
  });
})();
