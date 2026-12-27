// A newer movo is ready. One press backs up, updates and checks, and an older state can come back afterwards
export default async (t) => {
  await t.see('movo 0.2.0 is ready'); await t.see('Shows why a release was refused, not only that it was');
  await t.see("movo backs itself up first. If 0.2.0 doesn't start, it goes back to 0.1.0 by itself."); await t.see('Now running 0.1.0.');
  await t.see('3 backups kept');
  await t.look('ready');
  await t.press('Update to 0.2.0');
  await t.see('Updating to 0.2.0'); await t.see('People can keep browsing. Downloads carry on.');
  await t.look('updating');
  await t.see('movo is now 0.2.0', 20000);
  await t.see('movo 0.2.0'); await t.see('Up to date.');
  await t.see('Updated to 0.2.0'); await t.see('Before the update'); await t.see('4 backups kept');
  await t.look('updated');
  if (t.real) {
    const now = await t.api('GET', '/server'); t.is([now.version, now.update.newer], ['0.2.0', null], 'the server');
    t.is((await t.api('GET', '/server/history')).slice(0, 2).map((h) => h.title), ['Updated to 0.2.0', 'Backup made'], 'what happened');
  }
  // A mistake in the settings, and back to before it
  await t.press('Restore a backup');
  await t.see('Accounts, requests and settings go back to that moment. Your movies stay as they are.');
  await t.look('backups');
  const kept = t.real ? (await t.api('GET', '/backup')).backups.length : null, many = async () => { const r = await t.api('GET', '/requests'); return r.waiting.count + r.moving.count + r.ready.count; }, requests = t.real ? await many() : null;
  if (t.real) { t.is(kept, 4, 'backups'); await t.api('PUT', '/notify/titles', { on: false }); t.is((await t.api('GET', '/notify')).showTitles, false, 'the setting'); }
  await t.press('Just now');
  await t.press('Restore');
  await t.see('Restore this backup?'); await t.see('Requests and settings from after it are lost. movo makes a backup of today first, so you can change your mind.');
  await t.look('sure');
  await t.press('Restore');
  await t.see('Restored a backup', 20000); await t.see('5 backups kept'); await t.see('Before restoring an older one');
  if (!t.real) return;
  t.is((await t.api('GET', '/notify')).showTitles, true, 'the setting after going back');
  t.is([requests, await many()], [4, 4], 'requests');
};
