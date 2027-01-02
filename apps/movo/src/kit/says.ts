import type { IconName } from '../look';

/* What movo says in its one small message, and which one is there. Nothing is drawn here: a phone draws it in kit/Pill.tsx, a TV in kit/Pill.tv.tsx. The rules are those of prototype/messages.html.

   A message is for what the screen doesn't show. It is no place for an error: that stands where somebody pressed. Only when that place is gone, it comes here, with "Try again". */

/** The signs that one can have: on every device, a TV too */
export type SaySign = Extract<IconName, 'check' | 'checkcircle' | 'warn' | 'wifioff' | 'clock' | 'download' | 'captions' | 'mail'>;
export interface Message {
  /** One short sentence, without a full stop. A long name in it is cut (short), never its end */
  text: string;
  /** Left out: a tick */
  sign?: SaySign;
  /** Only the sign has a colour, and only when something is ready or wrong */
  tone?: 'ready' | 'need' | 'fail';
  /** A second line. Only "movo doesn't answer" has one */
  sub?: string;
  /** The one thing that can be pressed. A TV never draws it, because the message doesn't take the focus there */
  act?: { says: string; do: () => void };
  /** In place of act: a press opens something. says is for a screen reader */
  opens?: { says: string; do: () => void };
  /** It has time: it comes when nothing else is there, and takes nobody's place */
  later?: boolean;
}
/** n: another number is another message. The same number with other words has only changed its words, so nothing comes in anew and nothing is read out */
export interface Shown extends Message { n: number; stays: boolean }

/** How long it is there. reads: a screen reader is on */
export const long = (m: Pick<Message, 'text' | 'act'>, reads = false) => (reads ? 15_000 : Math.max(m.act ? 6000 : 3200, m.text.length * 65));
/** A very long name, cut between two words: "The Assassination of Jesse…" */
export function short(name: string, most = 28): string {
  if (name.length <= most) return name;
  const cut = name.slice(0, most), at = cut.lastIndexOf(' ');
  return `${(at > most * 0.55 ? cut.slice(0, at) : cut).replace(/[\s,.:;–-]+$/, '')}…`;
}

export interface Around {
  /** Calls after so many milliseconds, and gives back how to stop that */
  after: (ms: number, then: () => void) => () => void;
  now: () => number;
  /** A screen reader is on */
  reads: () => boolean;
  /** Says it aloud, once. atOnce: it went wrong, so it doesn't wait for a pause */
  aloud: (text: string, atOnce: boolean) => void;
}
export function makeSays({ after, now: clock, reads, aloud }: Around) {
  let now: Shown | null = null, n = 0, waits: Message[] = [], rests: Message | null = null, stop = () => {}, left = 0, since = 0, held = false, /** What was read out of the one that stays */ told = '';
  let from: Message | null = null;
  const ears = new Set<() => void>(), tell = () => ears.forEach((f) => f());
  const run = () => { stop(); since = clock(); if (left) stop = after(left, next); };
  function show(m: Message, stays = false) {
    from = m; now = { ...m, n: ++n, stays }; held = false; left = stays ? 0 : long(m, reads()); run(); tell();
    if (stays) once(m); else aloud(m.act ? `${m.text}. ${m.act.says}` : m.text, m.tone === 'fail');
  }
  /** The one that stays is read out when it comes, and again only when it says something else. Its second line isn't: that one counts seconds */
  const once = (m: Message) => { if (told !== m.text) { told = m.text; aloud(m.text, false); } };
  function next() {
    const m = waits.shift();
    if (m) show(m); else if (rests) { if (!now?.stays) show(rests, true); } else { stop(); now = null; left = 0; held = false; tell(); }
  }
  return {
    get now() { return now; },
    hear: (f: () => void) => { ears.add(f); return () => void ears.delete(f); },
    /** The newest one takes the place. Only one with a button isn't pushed away by one without, and that one waits. Gives back how to take it away before its time, when it isn't true any more */
    say(m: Message) { if (now && !now.stays && (m.later || (now.act && !m.act))) waits.push(m); else show(m); return () => { waits = waits.filter((x) => x !== m); if (now && from === m) next(); }; },
    /** One that stays until it is over: "movo doesn't answer". Another one can take its place for a moment, then it comes back. Call it again when its words change. null: it is over, and thanks says so, if somebody has seen it. */
    stays(m: Message | null, thanks?: Message) {
      const had = rests; rests = m;
      if (!m) { if (!had) return; told = ''; if (thanks) { if (now?.stays || !now) show(thanks); else waits.push({ ...thanks, later: true }); } else if (now?.stays) next(); return; }
      if (now?.stays) { now = { ...m, n: now.n, stays: true }; tell(); once(m); } else if (!now) show(m, true);
    },
    /** It doesn't go while a pointer or the focus is on it, and after that it has a moment left */
    hold(yes: boolean) { if (!left || yes === held) return; held = yes; if (yes) { stop(); left = Math.max(1500, left - (clock() - since)); } else run(); },
    press() { const m = now; if (!m) return; if (m.opens) return m.opens.do(); if (!m.act) return; stop(); const { do: does } = m.act; now = null; left = 0; does(); if (!now) next(); },
    /** Another person, or another home: what the one before did can't be taken back from here. That movo doesn't answer stays, it has its own end */
    clear() { waits = []; if (now && !now.stays) next(); },
  };
}

/** Nobody answered, or movo broke and only says that it did: that helps nobody, so the words of the place stand there, with "Try again". */
const MUTE = ['offline', 'broke', 'unknown'];
/** Whether movo itself says why something didn't work. */
export const tellsWhy = (e: unknown) => e instanceof Error && 'code' in e && !!e.message && !MUTE.includes(String(e.code));
