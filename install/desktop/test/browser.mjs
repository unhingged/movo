// Chromium from the tools that are here: web/node_modules/playwright-core, or MOVO_PLAYWRIGHT="folder of playwright-core"
import { createRequire } from 'node:module';
import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { fileURLToPath } from 'node:url';

const from = process.env.MOVO_PLAYWRIGHT || fileURLToPath(new URL('../../../web/node_modules/playwright-core', import.meta.url)), store = `${homedir()}/Library/Caches/ms-playwright`;
const shell = existsSync(store) ? readdirSync(store).filter((d) => d.startsWith('chromium_headless_shell-')).sort().slice(-1).flatMap((d) => readdirSync(`${store}/${d}`).map((e) => `${store}/${d}/${e}/chrome-headless-shell`)).find(existsSync) : undefined;
export const browser = () => createRequire(`${from}/package.json`)(from).chromium.launch({ executablePath: shell });
