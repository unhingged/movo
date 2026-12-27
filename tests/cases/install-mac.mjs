// Install movo on a Mac: the same window, with the background service and the menu in the bar at the top
import { desktop } from '../../install/desktop/test/case.mjs';

export default async (t) => {
  if (t.real) await desktop(t, false); else await t.press('Download for Mac');
  await t.see('movo runs as a background service');
  await t.look('where');
  await t.choose('Where', 'Applications, on the disk Storage');
  if (t.real) await t.page.evaluate(() => window.no());
  await t.press('Install'); if (!t.real) await t.press('Cancel');
  await t.see('macOS needs an administrator\'s permission');
  await t.press('Install'); if (!t.real) await t.press('Allow');
  await t.see('Adding the background service');
  await t.see('movo is running', 15000);
  await t.look('running');
  if (t.real) await desktop(t, false, { face: 'menu' }); else await t.press('movo menu');
  await t.see('Setup isn\'t finished yet');
  await t.press('Start with the computer');
  await t.press('Quit this menu'); await t.see('to get this menu back.'); // the prototype says "from the desktop", but on a Mac movo is in the Applications folder
};
