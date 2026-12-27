// For tests/cases: the use cases of installing begin before there is a movo, so the real run opens the program's own pages with a made-up program behind them.
// What the program really does behind them is tested by install/desktop/test/real.mjs.
import { fileURLToPath } from 'node:url';

const WINDOWS = [['C:\\Program Files\\movo', 'C:\\Program Files\\movo'], ['D:\\movo', 'D:\\movo']], MAC = [['/Applications', 'Applications, on this Mac'], ['/Volumes/Storage/Applications', 'Applications, on the disk Storage']];

/** Opens the setup window, or the menu with first = { face: 'menu', … }. Taken: the port belongs to node.exe. */
export async function desktop(t, w, { taken = false, ...first } = {}) {
  const where = w ? WINDOWS : MAC;
  await t.page.addInitScript(([first, taken]) => {
    const ears = {}, say = (name, payload, ms = 0) => setTimeout(() => ears[name]({ payload }), ms); let no = false;
    // As the real one: four jobs, one after the other, and a stop at the third when the port is taken
    const work = (from = 0) => { for (let i = from; i < 4; i++) say('work', taken && i === 2 ? { taken: 6686, by: 'node.exe', free: 6687 } : { i }, (i - from) * 300 + 10); if (!taken) say('work', { done: window.port ?? 6686 }, (4 - from) * 300); };
    window.no = () => { no = true; };
    const does = { start: () => first, install: () => { if (no) { no = false; say('work', { refused: true }); } else work(); }, port: ({ port }) => { window.port = port; taken = false; work(2); }, pause: ({ on }) => ({ paused: on }), boot: ({ on }) => ({ boot: on }), look: () => ({ newer: null }), owner: () => ({}) };
    window.asked = []; window.__TAURI__ = { event: { listen: (name, f) => { ears[name] = f; } }, core: { invoke: async (name, more) => { if (name !== 'size') window.asked.push(name); return does[name]?.(more); } } };
  }, [{ face: 'setup', w, where, dir: where[0][0], ip: '192.168.1.20', ...(first.face === 'menu' ? { state: 'running', mine: true, boot: true, port: 6686, version: '0.1.0', setupDone: false, paused: false, newer: null, trouble: null } : {}), ...first }, taken]);
  await t.page.goto(`file://${fileURLToPath(new URL('../ui/index.html', import.meta.url))}`); await t.see(first.face === 'menu' ? 'Open movo' : 'Install movo');
}
