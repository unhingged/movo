import type { Sign } from './signs';

/* How movo looks for its server: how long one try waits, when the next one is, what is said when, and which reason may be named. The times and the reasons are those of prototype/reconnect/words.js.
   Only the thinking, without a clock and without a device, so that it can be tested. reach.ts makes it run. */

const s = 1000;
/** SAY: the words come. SOON: the device knows a reason. WHY: nobody said anything. REST: it stops looking busy. EACH: how long one try waits. LONG: starting takes longer than usual */
export const TIMES = { SAY: s, SOON: 3 * s, WHY: 5 * s, REST: 15 * s, EACH: 5 * s, LONG: 180 * s } as const;
/** When it asks again while it is new, counted from the beginning, and the breaks after that */
const EARLY = [s, 3 * s, 7 * s, TIMES.REST], STARTING = 2 * s;
export const WAITS = [10 * s, 20 * s, 40 * s, 60 * s];

/** How the device is connected, as far as it says so. other: Wi-Fi or a cable. Which Wi-Fi it is, and whether a VPN is on, it doesn't say. */
export type Net = 'none' | 'cell' | 'other' | 'unknown';
/** off: no answer. vpn: the same on the mobile network, with an address that only works at home or through a VPN. net: no network. moved: the name isn't found. down: something is there, but not movo. start, stuck: movo answers, but isn't ready. stranger: another movo, as far as the device can tell. block: the iPhone's own switch for the local network */
export type Cause = 'off' | 'vpn' | 'net' | 'moved' | 'down' | 'start' | 'stuck' | 'cert' | 'stranger' | 'block';

export interface Lost {
  /** When it began to look */
  from: number;
  /** How often it asked */
  tries: number;
  /** Since when it asks. null: it waits */
  trying: number | null;
  /** When it asks next. null: it is asking */
  next: number | null;
  /** How many of the long breaks there were */
  breaks: number;
  /** What the last try told. null: none has ended yet */
  sign: Sign | null;
  /** What movo itself said, when it can't start */
  says?: string;
  /** Somebody pressed "Try now" */
  pressed: boolean;
}
export type Phase = 'mark' | 'say' | 'why' | 'rest';

/** spoken: somebody has just chosen this home, so there is no silent second. */
export const begin = (now: number, spoken = false): Lost => ({ from: spoken ? now - TIMES.SAY : now, tries: 0, trying: now, next: null, breaks: 0, sign: null, pressed: false });

/** near: the address only works at home or through a VPN. apple: an iPhone, an iPad or an Apple TV, which can forbid movo the local network and then says that it is offline. */
export function causeOf(sign: Sign | null, net: Net, near: boolean, apple: boolean): Cause {
  if (net === 'none') return 'net';
  if (sign === 'cert') return 'cert';
  if (sign === 'stranger') return 'stranger';
  if (sign === 'starting') return 'start';
  if (sign === 'stuck') return 'stuck';
  if (sign === 'refused' || sign === 'other') return 'down';
  if (sign === 'offline' && near && apple && net === 'other') return 'block';
  // A name such as movo.local isn't found when nobody at home answers to it, so that one didn't move
  if (sign === 'name' && !near) return 'moved';
  return near && net === 'cell' ? 'vpn' : 'off';
}

/** These never look busy: the device itself says when it is over, or movo answers already. */
const known = (c: Cause) => c === 'net' || c === 'block' || c === 'start' || c === 'stuck';
/** When the reason may be named. */
export const whyAt = (c: Cause) => (known(c) ? TIMES.SAY : c === 'off' ? TIMES.WHY : TIMES.SOON);

export function phaseOf(l: Lost, now: number, c: Cause): Phase {
  const t = now - l.from;
  if (t < TIMES.SAY) return 'mark';
  if (known(c)) return 'rest';
  if (t < whyAt(c)) return 'say';
  // The try that was already on its way when the time was over still belongs to what was before
  return t < TIMES.REST || (l.trying !== null && l.trying < l.from + TIMES.REST) ? 'why' : 'rest';
}

/** A try got no answer from movo. calm: somebody is using movo meanwhile, so the breaks are long as soon as they know about it. */
export function missed(l: Lost, now: number, sign: Sign, c: Cause, says?: string): Lost {
  const t = now - l.from, asked = l.trying === null ? 0 : now - l.trying, done = { ...l, tries: l.tries + 1, trying: null, sign, says, pressed: false };
  if (c === 'start') return { ...done, next: now + STARTING };
  // Without a network, too: the device says when it is back, but not every device says it
  if (known(c) || t >= TIMES.REST) return { ...done, next: now + WAITS[Math.min(l.breaks, WAITS.length - 1)]!, breaks: l.breaks + 1 };
  // Whoever has waited the whole time asks again at once. Whoever got a quick no waits a little
  return { ...done, next: asked >= TIMES.EACH - s ? now : l.from + EARLY.find((n) => n > t)! };
}
/** It asks. pressed: because somebody wants it now, and then the breaks begin anew. */
export const ask = (l: Lost, now: number, pressed = false): Lost => ({ ...l, trying: now, next: null, pressed, breaks: pressed ? 0 : l.breaks });
/** The network is another one, or somebody came back to the app: what was known about the way isn't true any more. The words stay where they are. */
export const anew = (l: Lost, now: number): Lost => ({ ...ask(l, now, true), pressed: false, sign: null, from: Math.min(l.from, now - TIMES.SAY) });

/** Whole seconds until the next try. null: it asks, or it goes on by itself as soon as it can. */
export const secondsLeft = (l: Lost, now: number, c: Cause) => (l.next === null || (known(c) && c !== 'stuck') ? null : Math.max(1, Math.ceil((l.next - now) / s)));
