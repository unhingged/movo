// Install movo on Windows: the setup window, a no to the administrator, the four jobs and the menu by the clock
import { desktop } from '../../install/desktop/test/case.mjs';

export default async (t) => {
  if (t.real) await desktop(t, true); else await t.press('Download for Windows');
  await t.see('movo runs as a Windows service');
  await t.look('where');
  await t.choose('Where', 'D:\\movo');
  if (t.real) await t.page.evaluate(() => window.no());
  await t.press('Install'); if (!t.real) await t.press('No');
  await t.see('Nothing was installed');
  await t.look('refused');
  await t.press('Install'); if (!t.real) await t.press('Yes');
  await t.see('Adding the Windows service');
  await t.see('movo is running', 15000);
  await t.see('http://localhost:6686'); await t.see('http://192.168.1.20:6686');
  await t.look('running');
  if (t.real) await desktop(t, true, { face: 'menu' }); else await t.press('movo menu');
  await t.see('Setup isn\'t finished yet');
  for (const line of ['Pause downloads', 'Resume downloads', 'Check for updates']) await t.press(line);
  await t.see('0.1.0 is the newest version');
  await t.press('Quit this menu'); await t.see('The server keeps running, so everyone can still use movo.');
  await t.press('Cancel'); await t.see('Start with the computer');
};
