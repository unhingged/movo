// The port is taken: movo says by whom, offers the next one, and goes on from there
import { desktop } from '../../install/desktop/test/case.mjs';

export default async (t) => {
  if (t.real) await desktop(t, true, { taken: true });
  await t.press('Install'); if (!t.real) await t.press('Yes');
  await t.see('Port 6686 is taken', 15000);
  await t.see('Another program on this computer, node.exe, already uses it.');
  await t.see('The address becomes http://192.168.1.20:6687');
  await t.look('taken');
  await t.type('Port for movo', '6686');
  await t.see('Choose a number from 1024 to 65535, not 6686.');
  await t.type('Port for movo', '6690');
  await t.press('Use this port');
  await t.see('movo is running', 15000);
  await t.see('http://localhost:6690');
  await t.look('running');
};
