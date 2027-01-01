// movo may read the folder and not write in it: one line, one list to follow, and Check again saves what waited
export default async (t) => {
  await t.see("movo can't save subtitles"); await t.see('It may look in /media/Movies, but not write. 2 titles have some waiting.');
  await t.look('overview');
  await t.press('See how to fix it'); await t.see('movo can read /media/Movies'); await t.see("So it can't put subtitles next to a film"); await t.see('take those three signs away. They mean "read only".');
  await t.look('list');
  await t.press('Close'); await t.go('settings-subtitles'); await t.see("movo can't save next to your films"); await t.see('2 titles have subtitles waiting.'); await t.gone('movo looks for them by itself');
  await t.look('page');
  if (t.mended) await t.mended();
  await t.press('See how to fix it'); await t.press('Check again'); await t.see('movo can save here now, and the subtitles are in place', 9000);
  await t.gone("movo can't save next to your films");
  await t.go('overview'); await t.see('Jellyfin and OpenSubtitles'); await t.gone("movo can't save subtitles");
};
