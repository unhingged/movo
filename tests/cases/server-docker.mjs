// A newer movo is ready, and movo runs in Docker. It says what is new and gives the two commands. There is no button that couldn't work
export default async (t) => {
  await t.see('movo 0.2.0 is ready'); await t.see('Shows why a release was refused, not only that it was');
  await t.see('Docker updates movo, so this happens in a terminal, in the folder with your compose file.');
  await t.see('docker compose pull docker compose up -d'); await t.see('Now running 0.1.0. In Docker.');
  await t.gone('Update to 0.2.0');
  await t.look('ready');
  await t.press('Copy the commands'); await t.see('Copied');
  t.is(await t.page.evaluate(() => navigator.clipboard.readText()), 'docker compose pull\ndocker compose up -d', 'what was copied');
  if (t.real) t.is(await t.api('GET', '/server').then((s) => [s.update.newer, s.update.byButton, s.update.canCheck]), ['0.2.0', false, true], 'the server');
};
