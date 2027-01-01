import { useSyncExternalStore } from 'react';

/* What movo says by itself. Nothing is drawn here, talk.tsx does that.

   A message (toast) is for what the page doesn't show, mostly with Undo. It is no place for an error: that stands beside what somebody pressed (here), and so does the answer
   to a check. Only when that place is gone, an error comes as a message. And when the page already shows it, nobody says it. */

export type Sign = 'check' | 'clock' | 'download' | 'warn';
export interface Message { n: number; text: string; sign: Sign; act?: { says: 'Undo' | 'Try again'; do: () => unknown; /** What movo says when that fails and nobody answered */ cant: string }; from: Element | null }
export type Tell = (text: string, undo?: () => unknown, sign?: Sign) => void;
/** '' and ready are good news, need isn't what somebody hoped for, fail went wrong */
export type Mood = '' | 'ready' | 'need' | 'fail';
export interface Words { n: number; text: string; mood: Mood; at: Element }

const ears = new Set<() => void>(), tell = () => ears.forEach((f) => f()), hear = (f: () => void) => { ears.add(f); return () => void ears.delete(f); };

// ---------- The one small message ----------
let n = 0, now: Message | null = null, waits: Message[] = [], timer: ReturnType<typeof setTimeout> | undefined, left = 0, since = 0, held = false;
export const useSaid = () => useSyncExternalStore(hear, () => now);

/** Longer with something to press, and longer for a long sentence */
const long = (m: Message) => Math.max(m.act ? 6000 : 3200, m.text.length * 65);
const run = () => { clearTimeout(timer); since = Date.now(); timer = setTimeout(next, left); };
function show(m: Message) { now = m; left = long(m); held = false; run(); tell(); }
function next() { const m = waits.shift(); if (m) show(m); else { clearTimeout(timer); now = null; tell(); } }
/** The newest one takes the place. Only one with a button isn't pushed away by one without, and that one waits. */
function say(m: Omit<Message, 'n' | 'from'>) { const one = { ...m, n: ++n, from: last }; if (now?.act && !m.act) waits.push(one); else show(one); }

/** toast('Declined', () => …): undo may give back a promise. When that fails, movo says so and offers it again. No full stop at the end. */
export const toast: Tell = (text, undo, sign = 'check') => say({ text: text.replace(/\.$/, ''), sign, act: undo && { says: 'Undo', do: undo, cant: "movo couldn't take that back" } });
/** For an error whose place is gone */
export const failed = (e: Error) => say({ text: e.message.replace(/\.$/, ''), sign: 'warn' });
/** movo didn't answer, or stumbled. Everything else would end the same way again. */
const passes = (e: Error) => { const { status } = e as { status?: number }; return status === undefined || status === 0 || status >= 500; };
/** Something went wrong where words have no place, as over a film. Where movo itself says why, its words come, because trying again would end the same way. Where nobody answered: cant, and "Try again". */
export const wentWrong = (e: Error, cant: string, again: () => unknown) => (passes(e) ? say({ text: cant, sign: 'warn', act: { says: 'Try again', do: again, cant } }) : failed(e));
export function press() {
  const act = now?.act; if (!act) return;
  next();
  Promise.resolve().then(act.do).catch((e: Error) => wentWrong(e, act.cant, act.do));
}
/** It doesn't go while the mouse or the keyboard is on it */
export function hold(yes: boolean) { if (!now || yes === held) return; held = yes; if (yes) { clearTimeout(timer); left = Math.max(1500, left - (Date.now() - since)); } else run(); }

// ---------- Words beside what was pressed, until the next press ----------
let words: Words | null = null, aloud = '', last: Element | null = null;
export const useWords = () => useSyncExternalStore(hear, () => words);
/** For a screen reader, what only changes on a button or beside it */
export const useAloud = () => useSyncExternalStore(hear, () => aloud);

/** What was pressed last. Take it before a wait, so that words still get to the right place when somebody goes on pressing. */
export const pressed = () => last;
/** here('movo is up to date', 'ready'): beside the button, in its row or field, or at the end of its sheet. at: what was pressed, when that is some time ago. */
export function here(text: string, mood: Mood = '', at = last) {
  const gone = () => (mood === 'fail' ? failed(new Error(text)) : toast(text, undefined, mood === 'need' ? 'warn' : 'check'));
  if (!at?.isConnected) return gone();
  const mine = words = { n: ++n, text, mood, at: place(at) };
  if (mood !== 'fail') aloud = text;
  tell();
  // The same answer often draws the page anew, and then the place can be gone a moment later
  setTimeout(() => { if (words === mine && !mine.at.isConnected) { words = null; gone(); } }, 400);
}
/** For useMutation: what goes wrong stands beside the button that started it. useMutation({ mutationFn, ...atButton }) */
export const atButton = { onMutate: pressed, onError: (e: Error, _: unknown, at: Element | null | undefined) => here(e.message, 'fail', at ?? last) };
/** The same for a promise: void save().catch(wrongHere()). Call it at the press. */
export const wrongHere = () => { const at = pressed(); return (e: Error) => here(e.message, 'fail', at); };
/** Only for a screen reader, and only for as long as the button says it */
export const murmur = (text: string) => { aloud = text; tell(); setTimeout(() => { if (aloud === text) { aloud = ''; tell(); } }, 2000); };

/* The main button of a sheet or of a setup step stands under what it is about, so its words go to the end of that */
const place = (b: Element): Element => b.closest('.sheet > :is(header, footer), .su-mid > footer')?.parentElement?.querySelector('.in, .su-in') ?? b.closest('.field') ?? b.closest('.row:not(button, a)') ?? b.closest('.copy, .acts, .note > div') ?? b.parentElement!;
const over = () => { if (words || aloud) { words = null; aloud = ''; tell(); } };
function pressing(e: Event) {
  const b = (e.target as Element).closest?.(e.type === 'change' ? 'select' : 'button, a, select, input, [role="button"]');
  if (!b || b.closest('.alert, .toasts')) return;
  last = b; over();
  // The same button again takes back what the message is about, so its Undo would be too late
  if (now?.act && now.from === b) next();
}
addEventListener('click', pressing, true); addEventListener('change', pressing, true); addEventListener('popstate', over);
