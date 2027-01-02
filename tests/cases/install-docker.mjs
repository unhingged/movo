// Install movo with Docker: a page on the web, before there is any movo. So the real run opens install/site, and install/test/docker.mjs starts its file for real.
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));

export default async (t) => {
  if (t.real) { await t.page.goto(`file://${root}install/site/index.html#docker`); await t.see('compose.yaml'); } else await t.press('Docker');
  await t.see('Put movo on a computer that stays on');
  await t.see('One computer at home runs movo. Everyone else opens it in a browser or on the phone.');
  for (const say of ['The program itself, always the newest version. Write a number in place of latest to stay on one.', 'Where people reach it: port 6686 on this computer.', 'movo\'s own data: accounts, requests and settings. This is the folder to back up.',
    'Your movies, series and downloads, in one line. With two separate lines Docker keeps them apart, and then every new movie has to be copied.', 'Who owns the files movo writes. Use your own user\'s numbers, so you can still open them.', 'Starts again after a restart or a power cut.', 'The name Docker shows, and the one that commands use.', 'Lets movo find programs that run on this computer outside Docker. Only Linux needs this line.',
    'Save the file on the computer that runs Docker, open a terminal in that folder and run this.', 'docker compose']) await t.see(say);
  await t.look('docker');
  await t.press('Copy'); await t.see('Copied');
  const copied = await t.page.evaluate(() => navigator.clipboard.readText());
  // The file in the project, the page on the web and the prototype say the same, letter for letter
  if (t.real) t.is(copied, readFileSync(`${root}install/docker/compose.yaml`, 'utf8'), 'what Copy gives');
  else t.is(readFileSync(`${root}install/docker/compose.yaml`, 'utf8').trimEnd(), copied.trimEnd(), 'the file in the project');
  await t.press('Windows'); await t.see('Asks for an administrator once, because it runs as a Windows service'); await t.look('windows');
  await t.press('Mac'); await t.see('macOS 14 or newer, Apple silicon or Intel'); await t.look('mac');
  if (!t.real) return;
  // The port is taken: the page can't know, Docker says it
  await t.press('Docker'); await t.page.locator('summary').click();
  await t.see('Port 6687'.slice(5)); await t.see('Another program on this computer already uses it. Choose a free one. The ports line above changes with it.');
  await t.see('"6687:6686"'); await t.see('Where people reach it: port 6687 on this computer.');
  await t.type('Port for movo', '80'); await t.see('Choose a number from 1024 to 65535, not 6686.');
  await t.type('Port for movo', '6690'); await t.gone('Choose a number'); await t.see('"6690:6686"');
};
