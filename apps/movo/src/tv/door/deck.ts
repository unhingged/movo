import { step, type Line, type Way } from '../play/couch';

/* The keyboard of the TV's door, as prototype/tv/in.js draws it: one long line on an Apple TV, rows on an Android TV. Only where every key is, in points of the drawing, so that it can be tested. */
export type Mode = 'abc' | 'ABC' | '123';
export type Field = 'who' | 'pw' | 'addr';
export interface Key { id: string; /** What it types. Without it, it does something else */ types?: string; mode?: Mode; look: 'letter' | 'wide' | 'go'; x: number; y: number; w: number; h: number }
export interface Deck { keys: Key[]; /** From the side of the screen, how wide, how high, and from its lower end */ left: number; width: number; high: number; low: number; /** The ground under the long line */ ground: { y: number; h: number } | null }

const WIDE: Record<string, [apple: number, android: number]> = { abc: [67.6, 59.6], ABC: [73.2, 65.2], '123': [67.3, 59.3], space: [86.9, 78.9], del: [64, 56] };
const NAMES: Record<string, string> = { '.': 'Dot', ':': 'Colon', '-': 'Dash', '/': 'Slash', '@': 'At', _: 'Underscore', ',': 'Comma', ';': 'Semicolon', '(': 'Bracket', ')': 'Closing bracket', '&': 'And', '"': 'Quote', '?': 'Question mark', '!': 'Exclamation mark', '+': 'Plus', '=': 'Equals', '#': 'Hash' };
/** For a screen reader, which passes over most signs. */
export const nameOf = (k: string) => NAMES[k] ?? k;

export function deck(rows: boolean, field: Field, mode: Mode): Deck {
  const big = (s: string) => [...(mode === 'ABC' ? s.toUpperCase() : s)], modes: Mode[] = field === 'addr' ? ['abc', '123'] : ['abc', 'ABC', '123'], num = mode === '123', keys: Key[] = [];
  const wide = (ids: string[], x: number, y: number, h: number) => ids.reduce((at, id) => { const w = WIDE[id]![rows ? 1 : 0]; keys.push({ id, look: 'wide', x: at, y, w, h, ...(id === 'space' ? { types: ' ' } : id === 'del' ? {} : { mode: id as Mode }) }); return at + w + 6; }, x);
  const letters = (l: string[], n: number, x: number, y: number, w: number, h: number, gap: number) => l.forEach((k, i) => keys.push({ id: `k${n + i}`, types: k, look: 'letter', x: x + i * (w + gap), y, w, h }));
  if (rows) {
    let n = 0;
    (num ? ['1234567890', '-/:;()&@"', '.,?!_+=#'] : ['qwertyuiop', 'asdfghjkl', 'zxcvbnm.@']).forEach((r, y) => { const l = big(r); letters(l, n, (600 - l.length * 60 + 6) / 2, y * 51, 54, 44, 6); n += l.length; });
    wide([...modes, 'space', 'del'], 0, 153, 44);
    keys.push({ id: 'go', look: 'go', x: 450, y: 153, w: 150, h: 46 });
    return { keys, left: 180, width: 600, high: 199, low: 26, ground: null };
  }
  const l = big(num ? '1234567890.:-/@_' : 'abcdefghijklmnopqrstuvwxyz');
  wide(modes, 0, 0, 46);
  letters(l, 0, 0, 64, 864 / l.length, 46, 0);
  wide(['space', 'del'], 0, 128, 46);
  keys.push({ id: 'go', look: 'go', x: 714, y: 128, w: 150, h: 46 });
  return { keys, left: 48, width: 864, high: 174, low: 40, ground: { y: 58, h: 58 } };
}

/** What can be chosen on the page, line by line: what stands over the keyboard, then its keys. go: whether there is anything to go on with. */
export function linesOf(above: Line[], d: Deck, go: boolean): Line[] {
  const by = new Map<number, Line>();
  for (const k of d.keys) if (go || k.id !== 'go') by.set(k.y, [...(by.get(k.y) ?? []), { id: k.id, x: (d.left + k.x) / 960, w: k.w / 960 }]);
  return [...above.filter((l) => l.length), ...[...by.entries()].sort(([a], [b]) => a - b).map(([, l]) => l)];
}

/** Between line i and the next one, from wherever the focus is: where Up and Down lead. The TV itself only looks straight up and down, and would find nothing in a gap. */
export function across(lines: Line[], i: number, on: string | null): string | null {
  const row = on === null ? -1 : lines.findIndex((l) => l.some((c) => c.id === on)), way: Way | null = row === i ? 'down' : row === i + 1 ? 'up' : null;
  return way ? step(lines, on!, way) : null;
}
/** The last button can't be pressed any more, and it had the focus: then what stands over its beginning has it. */
export function lost(lines: Line[], d: Deck): string | null {
  const go = d.keys.find((k) => k.id === 'go')!, x = (d.left + go.x) / 960, l = lines.at(-2);
  return l?.reduce((a, b) => (Math.abs(b.x - x) < Math.abs(a.x - x) ? b : a)).id ?? null;
}
