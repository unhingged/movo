/*
 * What the remote does while a film is on, after prototype/player/new/couch.js. While the film runs nothing lies over it. OK pauses, left and right go ten seconds, holding them runs
 * through small pictures. Up brings what can be chosen: the bar, and above it speed, sound and subtitles, each with a menu of its own. Down opens the episodes or the chapters, and from
 * there up comes to the words: Info, Episodes, Next episode. Back takes away what lies on top, then leaves.
 * There is no React in here and nothing of the TV, so every key can be tried in every state (couch.test.ts).
 */
import { SIDE, TOOL, toolLeft } from './where';

export type Way = 'up' | 'down' | 'left' | 'right';
export type Key = Way | 'ok' | 'back' | 'play';
/** held comes again and again while a key is down, let when it goes up after that */
export type How = 'press' | 'held' | 'let';
/** What is open. The first three are menus that grow out of their button, the last two lie below the bar */
export type Menu = 'speed' | 'sound' | 'subs';
export type Low = 'info' | 'eps';
export type Panel = '' | Menu | Low;
/** One thing that can be chosen: where it begins in its line and how wide it is, both as a part of the line. Up and down go to what is nearest */
export interface Cell { id: string; x: number; w: number }
export type Line = Cell[];

/** What the player knows about the film right now. */
export interface Film {
  at: number; length: number;
  /** It runs, or would if something came */
  runs: boolean;
  /** movo is still looking for it, or nothing comes */
  waits: boolean;
  ended: boolean;
  /** How many buttons lie under what went wrong. 0: nothing did */
  wrong: number;
  intro: boolean;
  /** The credits run */
  credits: boolean;
  next: boolean;
  /** The next one isn't here. ask: this person can ask for it, and nobody has yet */
  later: { ask: boolean } | null;
  /** Subtitles are on */
  words: boolean;
  /** There are some in the language of the sound that could help for a moment */
  help: boolean;
  /** It is an episode, so Info leads to the page of its series too */
  series: boolean;
  /** Episodes or chapters to choose from, and which one is on */
  shelf: { all: Line; now: string } | null;
  /** What the open menu holds, and what is chosen in it */
  menu: { all: Line[]; now: string } | null;
}
/** What the couch wants from the player. */
export interface Hands {
  play: () => void; pause: () => void; seek: (to: number) => void; lend: (until: number) => void;
  skip: () => void; next: () => void; ask: () => void; close: () => void;
  /** To the page of the series. It leaves as Back does. True: that page has to come first, and until then the film is on its own */
  series: () => boolean;
  /** Something in the shelf, in a menu or under what went wrong. True: whoever chose it wants to see the film now */
  choose: (id: string) => boolean;
  /** In the small message at the top, with its sign */
  say: (text: string, sign: 'captions') => void;
}
export interface Clock { now: () => number; after: (ms: number, does: () => void) => unknown; stop: (t: unknown) => void }
const REAL: Clock = { now: () => Date.now(), after: (ms, does) => setTimeout(does, ms), stop: (t) => clearTimeout(t as ReturnType<typeof setTimeout>) };

/** How far one picture is from the next while somebody holds a key: [after so many seconds, seconds of film, how long a picture stays] */
export const PACE: [number, number, number][] = [[0, 10, 150], [1.2, 30, 140], [2.8, 60, 125], [5, 180, 115]];
export const pace = (seconds: number) => PACE.filter((p) => p[0] <= seconds).at(-1)!;
/** "10 seconds back", "1 min 10 s on" */
export function far(sum: number): string {
  const s = Math.abs(sum);
  return `${s < 60 ? `${s} seconds` : `${Math.floor(s / 60)} min${s % 60 ? ` ${s % 60} s` : ''}`} ${sum < 0 ? 'back' : 'on'}`;
}
export const COUNT = 10;
const STAYS = 3600, SLEEPS = 9000, AGAIN = 1100, STRIP = 1500;
const NONE: Film = { at: 0, length: 0, runs: true, waits: true, ended: false, wrong: 0, intro: false, credits: false, next: false, later: null, words: true, help: false, series: false, shelf: null, menu: null };
/** Things of the same width, from one side to the other */
export const even = (ids: string[]): Line => ids.map((id, i) => ({ id, x: i / ids.length, w: 1 / ids.length }));
/** From and to in points, in a line that is 880 of them wide */
const cell = (id: string, from: number, to: number): Cell => ({ id, x: from / 880, w: (to - from) / 880 });
/** What comes by itself, where it lies */
const ACTS: Record<string, Line> = { skip: [cell('skip', 720, 880)], next: [cell('on', 632, 775), cell('stay', 793, 862)], later: [cell('ask', 526, 716), cell('stay', 734, 830)] };
/** The three round buttons, from the left: in the order of an Apple TV, and movo's own at the end */
export const MENUS: Menu[] = ['subs', 'sound', 'speed'];
const TOOLS: Line = MENUS.map((m, i) => cell(`t:${m}`, toolLeft(i) - SIDE, toolLeft(i) - SIDE + TOOL.size)), LOWS = ['w:info', 'w:eps'];
const isMenu = (p: Panel): p is Menu => (MENUS as Panel[]).includes(p);

/** Sideways stays in the line, up and down go to the next one, to whatever is nearest there. */
export function step(lines: Line[], from: string, way: Way): string | null {
  const row = lines.findIndex((l) => l.some((c) => c.id === from)), line = lines[row], i = line?.findIndex((c) => c.id === from) ?? -1, b = line?.[i];
  if (!b || !line) return null;
  if (way === 'left' || way === 'right') return line[i + (way === 'left' ? -1 : 1)]?.id ?? null;
  const there = lines[row + (way === 'up' ? -1 : 1)];
  if (!there?.length) return null;
  const off = (c: Cell) => Math.max(0, c.x - b.x - b.w, b.x - c.x - c.w) * 2 + Math.abs(c.x + c.w / 2 - b.x - b.w / 2) * 0.4 + Math.abs(c.x - b.x) * 0.2;
  return there.reduce((best, c) => (off(c) < off(best) - 1e-6 ? c : best)).id;
}

export class Couch {
  ui = false;
  panel: Panel = '';
  /** Paused for a while: the film says what it is, as large as a poster */
  rest = false;
  /** Somebody runs through the film. hold: as long as the key is down, and the film stands still meanwhile. n counts the pictures */
  run: { at: number; step: number; hold: boolean; way: -1 | 1; ms: number; n: number } | null = null;
  /** What has the focus. null: nothing, the film is alone */
  on: string | null = null;
  /** Seconds until the next episode begins, and whether somebody would rather see the credits */
  left = COUNT;
  stays = false;
  /** Small words that go by themselves. n: another one, even when it says the same */
  jump: { text: string; back: boolean; n: number } | null = null;
  sign: { runs: boolean; n: number } | null = null;
  /** A screen reader is on. Then the buttons stay: what somebody listens to must not go away */
  reads = false;

  private film: Film = NONE;
  private want = '';
  private asked = '';
  private row = 0;
  private held: Panel = '';
  private sum = 0;
  private nudged = -9999;
  private lent = 0;
  private lentTold = false;
  private ran = false;
  private since = 0;
  private count = 0;
  private timers: Record<string, unknown> = {};
  constructor(private hands: Hands, private paint: () => void, private clock: Clock = REAL) {}

  // ---------- What the player hands in ----------

  /** With every drawing, before anything is drawn. */
  see(film: Film, hands: Hands) {
    const was = this.film;
    this.film = film; this.hands = hands;
    if (this.lent && film.at >= this.lent + 1) this.lent = 0;
    if (!film.credits) { this.left = COUNT; this.stays = false; }
    // Somebody plays or pauses it from elsewhere
    if (film.runs) { this.stop('sleep'); if (this.rest) { this.rest = false; this.wake(STAYS); } } else this.nap();
    // What kept the buttons is over by itself: movo answers again, or it plays from elsewhere
    if (this.ui && ((was.wrong && !film.wrong) || (!was.runs && film.runs)) && !('rest' in this.timers)) this.wake(STAYS);
    this.settle();
    return this;
  }
  /** Another film or episode */
  begin() {
    this.halt();
    Object.assign(this, { panel: '', rest: false, run: null, on: null, left: COUNT, stays: false, jump: null, sign: null, want: '', asked: '', sum: 0, nudged: -9999, lent: 0 });
    this.wake(STAYS);
  }
  /** The player is gone. */
  halt() { for (const k of Object.keys(this.timers)) this.stop(k); }
  /** Once a second. */
  beat() {
    const f = this.film;
    if (f.ended && !f.wrong) { if (f.next) this.hands.next(); else if (!f.later || this.stays) this.hands.close(); return; }
    if (this.card !== 'next' || this.stays || !f.runs || f.waits || this.run?.hold) return;
    this.left -= 1;
    if (this.left <= 0) this.hands.next();
    this.paint();
  }

  // ---------- What lies there ----------

  /** next: the next episode comes. later: it isn't here */
  get card(): 'next' | 'later' | null { const f = this.film; return f.wrong || this.panel || !f.credits ? null : f.next ? 'next' : f.later && !this.stays ? 'later' : null; }
  get skip() { const f = this.film; return f.intro && !f.wrong && !this.panel; }
  /** Subtitles that are only there for a moment */
  get lends() { return !this.film.words && this.film.at < this.lent; }
  private get acts(): string[] { const c = this.card; return this.skip ? ['skip'] : c === 'next' ? (this.stays ? ['on'] : ['on', 'stay']) : c === 'later' ? (this.film.later!.ask ? ['ask', 'stay'] : ['stay']) : []; }
  get lines(): Line[] {
    const f = this.film, acts = this.acts;
    if (f.wrong) return [even(['main', 'second'].slice(0, f.wrong))];
    // Whoever runs through the film sees nothing but the pictures and the bar
    if (this.run) return [];
    if (this.low) return [even(this.words), ...(this.panel === 'info' ? [even(['first']), ...(f.series ? [even(['series'])] : [])] : [f.shelf?.all ?? []])];
    if (this.panel) return f.menu?.all ?? [];
    return [...(acts.length ? [ACTS[this.skip ? 'skip' : this.card!]!.filter((c) => acts.includes(c.id))] : []), ...(this.ui ? [TOOLS, even(['bar'])] : [])];
  }
  /** Info or the episodes are open, and everything stands higher */
  get low() { return this.panel === 'info' || this.panel === 'eps'; }
  get menu(): Menu | null { return isMenu(this.panel) ? this.panel : null; }
  /** The words below the bar */
  get words(): string[] { const f = this.film; return ['w:info', ...(f.shelf ? ['w:eps'] : []), ...(f.next ? ['w:next'] : [])]; }

  // ---------- Which one is chosen ----------

  /** What comes by itself is chosen at once, so OK skips the intro. It never takes the choice away from somebody who is choosing. */
  private settle() {
    const all = this.lines.flat().map((c) => c.id), was = this.on, there = (id: string | null) => id !== null && all.includes(id), f = this.film;
    const acts = this.acts, pop = f.wrong || this.panel || (acts[0] !== 'skip' && this.stays) ? '' : acts[0] ?? '', came = !!pop && pop !== this.asked;
    this.asked = pop;
    if (!all.length) { this.on = null; return; }
    if (this.want && there(this.want)) { this.on = this.want; this.want = ''; return; }
    if (came && (!this.ui || was === null || was === 'bar')) { this.on = pop; return; }
    if (there(was)) { this.row = this.lines.findIndex((l) => l.some((c) => c.id === was)); return; }
    // "Find German" says that it is looking, and "Another language" makes room for them: what stands there now is next
    if (was !== null && isMenu(this.panel) && this.held === this.panel) { this.on = this.lines[Math.min(this.row, this.lines.length - 1)]![0]!.id; return; }
    this.held = this.panel;
    const start = f.wrong ? 'main' : this.panel === 'info' ? 'first' : this.panel === 'eps' ? f.shelf?.now ?? null : this.panel ? f.menu?.now ?? null : pop || (this.ui ? 'bar' : '');
    this.on = there(start) ? start : this.ui || f.wrong ? all[0]! : null;
  }

  // ---------- The remote ----------

  key(k: Key, how: How = 'press') {
    if (how !== 'let') this.stop('sleep');
    this.does(k, how);
    this.nap(); this.settle(); this.paint();
  }
  /** Whoever pauses and puts the remote away. Letting go of a key doesn't count */
  private nap() {
    const still = () => !this.film.runs && !this.film.wrong && !this.panel && !this.run;
    if (still() && !this.rest && !('sleep' in this.timers)) this.start('sleep', SLEEPS, () => { if (still()) { this.rest = true; this.paint(); } });
  }
  private does(k: Key, how: How) {
    const was = this.ui, side = k === 'left' ? -1 : k === 'right' ? 1 : 0, press = how === 'press', f = this.film;
    if (this.run?.hold) { if (how === 'let' && side) this.land(); else if (k === 'back' && press) this.drop(); return; }
    if (f.wrong) { if (press && k === 'back') this.hands.close(); else if (press && k === 'ok') this.choose(); else if (how !== 'let') this.move(k); return; }
    if (this.rest) {
      if (how === 'let') return;
      this.rest = false;
      if (k === 'back') this.hands.close(); else if (k === 'ok' || k === 'play') this.pause(); else this.wake(STAYS);
      return;
    }
    if (k === 'back') {
      if (!press) return;
      if (this.panel) { this.leave(); this.wake(STAYS); } else if (this.asked && this.asked !== 'skip') { this.stays = true; if (!was) this.hide(); } else if (was && f.runs && !f.waits && !this.reads) this.hide(); else this.hands.close();
      return;
    }
    if (k === 'play') { if (press) this.pause(); return; }
    if (how === 'let') return;
    if (this.panel) { this.wake(STAYS); if (k === 'ok') { if (press) this.choose(); } else if (this.low) this.below(k, press); else this.move(k); return; }
    const tool = !!this.on?.startsWith('t:'), card = this.on !== null && this.on !== 'skip' && this.acts.includes(this.on);
    if (side && !tool) { if (card && step(this.lines, this.on!, k as Way)) this.move(k); else if (press) this.nudge(side); else this.hold(side); return; }
    if (k === 'ok') {
      if (!press) return;
      if (this.on === null) this.pause(); else if (card || this.on === 'skip') { this.choose(); if (!was) this.hide(); } else { this.wake(STAYS); this.choose(); }
      return;
    }
    if ((k === 'up' || k === 'down') && !was) { if (press) { this.wake(STAYS); this.want = 'bar'; } return; }
    this.wake(STAYS);
    if (k === 'down' && this.on === 'bar') { this.open(f.shelf ? 'eps' : 'info'); return; }
    this.move(k);
  }
  /** Below the bar: the words, and what the open one shows. From word to word that goes along */
  private below(k: Way, press: boolean) {
    const word = this.on?.startsWith('w:'), all = this.words, i = all.indexOf(this.on ?? '');
    if (!word) { if (k === 'up' && this.on !== 'series') this.on = `w:${this.panel}`; else this.move(k); return; }
    if (k === 'up') { if (press) this.leave(); return; }
    if (k === 'down') { this.on = this.panel === 'info' ? 'first' : this.film.shelf!.now; return; }
    const to = all[i + (k === 'left' ? -1 : 1)];
    if (!to) return;
    if (LOWS.includes(to)) this.panel = to.slice(2) as Low;
    this.on = to;
  }
  private move(k: Key) { if (this.on && k !== 'ok' && k !== 'back' && k !== 'play') this.on = step(this.lines, this.on, k) ?? this.on; }
  /** Somebody pressed what is chosen. */
  private choose() {
    const id = this.on;
    if (id === null) return;
    if (id === 'bar') this.pause();
    else if (id === 'skip') this.hands.skip();
    else if (id === 'on' || id === 'w:next') this.hands.next();
    else if (id === 'stay') this.stays = true;
    else if (id === 'ask') this.hands.ask();
    else if (id === 'first') { this.panel = ''; this.want = 'bar'; this.seek(0); this.wake(STAYS); }
    else if (id === 'series') { if (this.hands.series()) { this.panel = ''; this.hide(); } }
    else if (id.startsWith('w:')) { if (id.slice(2) === this.panel) this.leave(); else this.open(id.slice(2) as Low); }
    else if (id.startsWith('t:')) this.open(id.slice(2) as Menu);
    else if (this.film.wrong) this.hands.choose(id);
    else { if (this.hands.choose(id)) { this.panel = ''; this.want = 'bar'; } this.wake(STAYS); }
  }
  private open(p: Panel) { this.panel = p; this.wake(STAYS); }
  /** The keys that only some remotes have: they let it run, and the next press stops there */
  ride(way: -1 | 1) { if (this.run?.hold) this.land(); else if (!this.panel && !this.film.wrong) { this.rest = false; this.hold(way); } this.settle(); this.paint(); }
  again() { if (this.film.wrong) return; this.panel = ''; this.rest = false; this.seek(0); this.want = 'bar'; this.wake(STAYS); this.settle(); this.paint(); }
  private leave() { this.want = this.low ? 'bar' : `t:${this.panel}`; this.panel = ''; }

  // ---------- It comes, it goes ----------

  private wake(ms: number) {
    this.ui = true;
    this.start('rest', ms, () => {
      const f = this.film;
      // Something else keeps it there, and what ends that winds it up again
      if (!f.runs || this.panel || f.wrong || this.run || this.reads) return;
      if (f.waits) { this.wake(1000); return; }
      this.hide(); this.settle(); this.paint();
    });
  }
  private hide() { this.stop('rest'); this.ui = false; if (this.run) this.over(); if (this.stays) this.on = null; }
  private pause() {
    const runs = !this.film.runs || this.film.ended;
    if (runs) this.hands.play(); else this.hands.pause();
    this.film = { ...this.film, runs };
    this.want = 'bar'; this.wake(STAYS); this.sign = { runs, n: ++this.count };
  }
  /** Without a key: a screen reader was just switched on */
  show() { this.wake(STAYS); this.settle(); this.paint(); }

  // ---------- Ten seconds, and running through the film ----------

  private seek(to: number) {
    const at = Math.max(0, Math.min(to, this.film.length - 0.5));
    this.film = { ...this.film, at }; this.left = COUNT; this.hands.seek(at);
  }
  private nudge(d: -1 | 1) {
    const from = this.film.at, now = this.clock.now(), more = now - this.nudged < AGAIN;
    this.nudged = now; this.sum = more && Math.sign(this.sum) === d ? this.sum + d * 10 : d * 10;
    if (d < 0 && !this.film.words && this.film.help) this.lend(from);
    this.seek(from + d * 10);
    this.jump = { text: far(this.sum), back: d < 0, n: ++this.count }; this.start('jump', 900, () => { this.jump = null; this.paint(); });
    if (this.ui) this.wake(STAYS);
    if (!more) return;
    this.run = { at: this.film.at, step: 10, hold: false, way: d, ms: 170, n: ++this.count };
    this.wake(STAYS); this.start('strip', STRIP, () => { this.over(); this.wake(STAYS); this.settle(); this.paint(); });
  }
  /** What was said a moment ago, for somebody who watches without subtitles */
  private lend(until: number) { this.lent = Math.max(this.lent, until); this.hands.lend(this.lent); if (!this.lentTold) { this.lentTold = true; this.hands.say('With subtitles until you are back there', 'captions'); } }
  private hold(way: -1 | 1) {
    if (!this.film.length) return;
    this.stop('strip'); this.ran = this.film.runs; this.since = this.clock.now(); this.run = { at: this.film.at, step: 10, hold: true, way, ms: 150, n: ++this.count };
    if (this.ran) this.hands.pause();
    this.wake(STAYS); this.go();
  }
  private go() {
    const r = this.run;
    if (!r?.hold) return;
    const [, by, ms] = pace((this.clock.now() - this.since) / 1000);
    this.run = { ...r, step: by, ms, at: Math.max(0, Math.min(r.at + r.way * by, this.film.length - 5)), n: ++this.count };
    this.start('strip', ms, () => { this.go(); this.paint(); });
  }
  private over() { this.stop('strip'); this.run = null; }
  private land() { const to = this.run!.at; this.over(); this.seek(to); if (this.ran) this.hands.play(); this.want = 'bar'; this.wake(STAYS); }
  private drop() { this.over(); if (this.ran) this.hands.play(); this.want = 'bar'; this.wake(STAYS); }

  private start(name: string, ms: number, does: () => void) { this.stop(name); this.timers[name] = this.clock.after(ms, () => { delete this.timers[name]; does(); }); }
  private stop(name: string) { if (name in this.timers) { this.clock.stop(this.timers[name]); delete this.timers[name]; } }
}
