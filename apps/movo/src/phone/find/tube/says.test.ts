import { describe, expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { address, after, DONE, filling, heard, HOST, large, leads, lying, pageOf, SCRIPT, upright, ways, whoOf, type Turn } from './says';

const WHO = whoOf('com.unhingged.movo'), page = (more = {}) => pageOf({ key: 'aqz-KE-bpKQ', name: 'A film', who: WHO, whole: false, ...more });

describe('what comes next', () => {
  const t: Turn = { at: 0, is: 'load' };
  test('it plays', () => expect(after(t, 'plays', 3)).toEqual({ at: 0, is: 'play' }));
  test('one that isn\'t allowed here leaves its turn to the next', () => expect(after({ at: 0, is: 'play' }, 'refused', 3)).toEqual({ at: 1, is: 'load' }));
  test('after the last one there is none', () => expect(after({ at: 2, is: 'load' }, 'refused', 3)).toEqual({ at: 2, is: 'gone' }));
  test('silence means there is no way, and no other trailer is tried', () => expect(after(t, 'silent', 3)).toEqual({ at: 0, is: 'off' }));
  test('at its end it closes', () => expect(after({ at: 0, is: 'play' }, 'over', 3)).toBeNull());
});

describe('who asks', () => {
  test('the app\'s own id as an address in small letters', () => { expect(whoOf('com.Unhingged.Movo.Dev')).toBe('https://com.unhingged.movo.dev'); expect(whoOf(null)).toBe('https://com.unhingged.movo'); });
  test('the player gets it too', () => { const a = new URL(address('aqz-KE-bpKQ', WHO, false)); expect([a.origin, a.pathname, ...['autoplay', 'playsinline', 'enablejsapi', 'origin', 'fs'].map((k) => a.searchParams.get(k))]).toEqual([HOST, '/embed/aqz-KE-bpKQ', '1', '1', '1', WHO, '0']); });
  test('a tablet has the player\'s own button for full screen', () => { expect(new URL(address('a', WHO, true)).searchParams.has('fs')).toBe(false); expect(page({ whole: true })).toContain('allowfullscreen'); expect(page()).not.toContain('fullscreen'); });
});

describe('the page', () => {
  test('holds YouTube\'s player and nothing else', () => {
    expect(page()).toContain(`content="default-src 'none'; frame-src ${HOST}; script-src 'nonce-movo'; style-src 'nonce-movo'"`);
    expect([...page().matchAll(/https?:\/\/[^\s"'&;?]+/g)].map((x) => new URL(x[0]).origin).filter((x) => x !== HOST)).toEqual([]);
    expect(page().match(/<iframe/g)).toHaveLength(1);
  });
  test('sends where it comes from, or YouTube answers with error 153', () => expect(page()).toContain('referrerpolicy="strict-origin-when-cross-origin"'));
  test('a name is only ever text', () => { const s = page({ name: '"><script>x</script>', key: '"><b>' }); expect(s).not.toContain('<script>x'); expect(s).not.toContain('<b>'); expect(s.match(/<script/g)).toHaveLength(1); });
});

/** The script of the page, with a made-up player. */
function run() {
  type Hear = (e: { origin: string; source: unknown; data: unknown }) => void;
  const said: string[] = [], asked: { what: Record<string, unknown>; to: string }[] = [], ears: Record<string, () => void> = {}, inside = { postMessage: (m: string, to: string) => asked.push({ what: JSON.parse(m), to }) }; let hear: Hear = () => {}, knock: (() => void) | null = null, soon: (() => void) | null = null;
  const film = { style: {} as Record<string, unknown>, contentWindow: inside, addEventListener: (k: string, f: () => void) => { ears[k] = f; } }, doc = { hidden: false, getElementById: () => film, addEventListener: (k: string, f: () => void) => { ears[k] = f; } };
  const win = { ReactNativeWebView: { postMessage: (m: string) => said.push(m) }, addEventListener: (k: string, f: Hear) => { if (k === 'message') hear = f; else ears[k] = f as () => void; } } as Record<string, unknown>;
  new Function('window', 'document', 'setInterval', 'clearInterval', 'setTimeout', 'clearTimeout', SCRIPT)(win, doc, (f: () => void) => { knock = f; return 1; }, () => { knock = null; }, (f: () => void) => { soon = f; return 1; }, () => { soon = null; });
  return { said, asked, doc, ears, film, turns: () => (win.movoTurns as () => void)(), later: () => soon?.(), stop: () => (win.movoStops as () => void)(), knocks: () => !!knock, knock: () => knock?.(), hear: (data: unknown, origin = HOST, source: unknown = inside) => hear({ origin, source, data: typeof data === 'string' ? data : JSON.stringify(data) }) };
}
describe('between the page and the player', () => {
  test('black while a turn begins, and back with the new size or by itself', () => {
    const x = run(); x.ears.resize!(); expect(x.film.style.opacity).toBeUndefined();
    x.turns(); expect(x.film.style.opacity).toBe(0); x.ears.resize!(); expect(x.film.style.opacity).toBe(1);
    x.turns(); x.later(); expect(x.film.style.opacity).toBe(1);
  });
  test('it knocks until it is heard, and then asks to be told', () => {
    const x = run(); expect(x.asked).toEqual([]);
    x.ears.load!(); x.knock(); expect(x.asked.map((a) => a.what.event)).toEqual(['listening', 'listening']); expect(x.knocks()).toBe(true);
    x.hear({ event: 'onReady' }); expect(x.knocks()).toBe(false); expect(x.said.map(heard)).toEqual(['plays']);
    expect(x.asked.slice(2).map((a) => a.what)).toEqual(['onError', 'onStateChange'].map((e) => ({ event: 'command', func: 'addEventListener', args: [e], id: 1, channel: 'widget' }))); expect(x.asked.every((a) => a.to === HOST)).toBe(true);
  });
  test('not allowed, and over', () => { const x = run(); x.ears.load!(); x.hear({ event: 'onReady' }); x.hear({ event: 'onStateChange', info: 1 }); x.hear({ event: 'onError', info: 150 }); x.hear({ event: 'onStateChange', info: 0 }); expect(x.said.map(heard)).toEqual(['plays', 'refused', 'over']); });
  test('one that says no right after its greeting is never seen', () => {
    const no = { event: 'initialDelivery', info: { videoData: { isPlayable: false } } }, x = run(), y = run();
    x.ears.load!(); x.hear(no); expect(x.said).toEqual([]); x.hear({ event: 'onError', info: 150 }); x.later(); expect(x.said.map(heard)).toEqual(['refused']);
    // It keeps silent about why: then somebody sees what it shows itself
    y.ears.load!(); y.hear(no); y.later(); expect(y.said.map(heard)).toEqual(['plays']);
  });
  test('nobody else is heard', () => { const x = run(); x.ears.load!(); x.hear({ event: 'onReady' }, 'https://www.example.com'); x.hear({ event: 'onReady' }, HOST, {}); x.hear('no JSON'); x.hear('null'); expect(x.said).toEqual([]); });
  test('it stops when it is told to, and when nobody can see it', () => { const x = run(), stops = () => x.asked.filter((a) => a.what.func === 'pauseVideo').length; x.stop(); expect(stops()).toBe(1); x.ears.visibilitychange!(); expect(stops()).toBe(1); x.doc.hidden = true; x.ears.visibilitychange!(); expect(stops()).toBe(2); });
  test('what isn\'t known counts for nothing', () => { for (const s of ['', '{}', 'null', '[]', '{"is":"silent"}', '{"is":{}}', 5, null, `{"is":"plays","x":"${'x'.repeat(500)}"}`]) expect(heard(s)).toBeNull(); });
});

describe('where it may go', () => {
  test('the page itself, and what the player needs in its own frame', () => {
    for (const url of ['about:blank', WHO, `${WHO}/`]) expect(ways({ url }, WHO)).toEqual({ load: true, out: null });
    for (const url of [address('a', WHO, false), 'https://www.youtube.com/x', 'about:srcdoc', 'blob:https://www.youtube-nocookie.com/1']) expect(ways({ url, isTopFrame: false }, WHO)).toEqual({ load: true, out: null });
  });
  test('whatever wants the place of the page opens outside', () => {
    const url = 'https://www.youtube.com/watch?v=aqz-KE-bpKQ';
    expect(ways({ url, isTopFrame: true }, WHO)).toEqual({ load: false, out: url });
    // Android doesn't say which it is, and only asks about this one
    expect(ways({ url }, WHO)).toEqual({ load: false, out: url });
    expect(ways({ url: `${WHO}.example.com/`, isTopFrame: true }, WHO).load).toBe(false);
    expect(ways({ url: 'http://example.com/', isTopFrame: false }, WHO)).toEqual({ load: false, out: null });
  });
  test('only pages and YouTube\'s own links are opened', () => {
    expect(leads('intent://www.youtube.com/watch?v=aqz-KE-bpKQ#Intent;package=com.google.android.youtube;scheme=https;end')).toBe('https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    for (const url of ['vnd.youtube:aqz-KE-bpKQ', 'vnd.youtube://aqz-KE-bpKQ?x=1', 'youtube://www.youtube.com/watch?v=aqz-KE-bpKQ']) expect(leads(url)).toBe('https://www.youtube.com/watch?v=aqz-KE-bpKQ');
    for (const url of ['javascript:alert(1)', 'file:///etc/hosts', 'http://example.com', 'tel:123', 'intent://example.com/#Intent;end', 'movo://title/1', 'data:text/html,x', 'https://', '']) expect(leads(url)).toBeNull();
  });
});

describe('how large it gets', () => {
  /** Lying down: iPhone SE to Pro Max, small and tall Android phones, one that unfolds */
  const LIE = [[667, 375], [812, 375], [844, 390], [874, 402], [932, 430], [956, 440], [740, 360], [800, 360], [915, 412], [960, 432], [780, 720]] as const, r = (s: { width: number; height: number }) => s.width / s.height;
  test('never smaller than YouTube allows', () => { for (const w of [280, 320, 360, 402, 440]) expect(upright(w - 20).height).toBeGreaterThanOrEqual(200); for (const [w, h] of LIE) { const s = lying(w - 32, h - 134, 236); expect(Math.min(s.width, s.height)).toBeGreaterThanOrEqual(200); } });
  test('as drawn', () => { expect(upright(382)).toEqual({ width: 382, height: 214 }); expect(filling(874, 402)).toEqual({ width: 714, height: 402, left: 80, top: 0 }); });
  test('nothing lies on it in full screen, and all of it is on the screen', () => { for (const [w, h] of LIE) { const s = filling(w, h); expect(s.left + s.width).toBeLessThanOrEqual(w - DONE.width - DONE.edge); expect(s.left).toBeGreaterThanOrEqual(0); expect(s.top).toBeGreaterThanOrEqual(0); expect(s.top + s.height).toBeLessThanOrEqual(h); expect(Math.abs(r(s) - 16 / 9)).toBeLessThan(0.02); } });
  test('while the phone still turns, "Done" stands above it', () => { for (const [h, w] of LIE.slice(0, 10)) expect(filling(w, h).top).toBeGreaterThanOrEqual(DONE.top + DONE.height); });
  test('on a tablet its words have room below it', () => { const s = large(971, 407, 80); expect(s.height).toBeLessThanOrEqual(327); expect(Math.abs(r(s) - 16 / 9)).toBeLessThan(0.02); });
});

describe('only here', () => {
  const app = join(import.meta.dir, '../../../..'), all = (dir: string): string[] => readdirSync(join(app, dir), { withFileTypes: true }).flatMap((f) => (f.isDirectory() ? all(`${dir}/${f.name}`) : /\.tsx?$/.test(f.name) ? [`${dir}/${f.name}`] : []));
  test('one file knows the web view', () => expect(all('src').filter((f) => !f.includes('.test.') && /from 'react-native-webview'/.test(readFileSync(join(app, f), 'utf8')))).toEqual(['src/phone/find/tube/Film.tsx']));
  test('an app without the web view starts, and opens a trailer outside', () => {
    const read = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');
    // Whoever imports Film imports the package, and that stops an app that was built without it
    for (const f of all('src').filter((x) => !x.includes('.test.'))) expect([f, /^import (?!type )[^\n]*from '[^']*\/Film'/m.test(readFileSync(join(app, f), 'utf8'))]).toEqual([f, false]);
    expect(read('Tube.tsx')).toContain("require('./Film')"); expect(read('useTube.ts')).toContain('return HAS ? tube : null'); expect(read('../todo.ts')).toContain('if (tube) tube.open(); else out(');
  });
  test('no finger closes the page while the trailer fills the screen', () => {
    const [, far] = readFileSync(join(app, 'src/kit/Opens.tsx'), 'utf8').match(/const NOWHERE = (\{[^}]*\})/) ?? [], n = new Function(`return ${far}`)() as Record<string, number>;
    // What is left out counts as 0 there, and 0 is every finger
    expect([n.maxX, n.maxY]).toEqual([0, 0]); expect(n.quick).toBeGreaterThan(1e5); expect(n.rests).toBeGreaterThan(3600);
  });
  test('nothing that a TV shows leads there', () => {
    const files = new Set(all('src')), seen = new Set<string>(), next = all('src/tv').filter((f) => !f.includes('.test.')), find = (from: string, to: string) => { const at = to.startsWith('@/') ? join('src', to.slice(2)) : join(dirname(from), to); return ['', '/index'].flatMap((i) => ['.tv.tsx', '.tv.ts', '.tsx', '.ts'].map((e) => at + i + e)).find((f) => files.has(f)); };
    for (let f = next.pop(); f; f = next.pop()) { if (seen.has(f)) continue; seen.add(f); for (const [, to] of readFileSync(join(app, f), 'utf8').matchAll(/(?:from|import|require\() ?'((?:@|\.{1,2})\/[^']+)'/g)) { const x = find(f, to!); if (x) next.push(x); } }
    expect(seen.size).toBeGreaterThan(150); expect([...seen].filter((f) => f.includes('/tube/'))).toEqual([]);
  });
  test('the TV app is built without it', () => {
    const at = join(app, 'react-native.config.js'), read = (tv: string) => { const m = { exports: {} as { dependencies: Record<string, unknown> } }; new Function('module', 'process', readFileSync(at, 'utf8'))(m, { env: { EXPO_TV: tv } }); return m.exports.dependencies['react-native-webview']; };
    expect(read('1')).toEqual({ platforms: { ios: null, android: null } }); expect(read('')).toBeUndefined();
  });
  test('it is the one this Expo was tried with', () => { const has = (f: string) => JSON.parse(readFileSync(join(app, f), 'utf8')); expect(has('package.json').dependencies['react-native-webview']).toBe(has('node_modules/expo/bundledNativeModules.json')['react-native-webview']); });
});
