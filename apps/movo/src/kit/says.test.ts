import { describe, expect, test } from 'bun:test';
import { long, makeSays, short, tellsWhy, type Message } from './says';

/** A clock that only goes on when it is told to */
function room(reads = false) {
  let at = 0, jobs: { at: number; then: () => void }[] = [];
  const heard: string[] = [], says = makeSays({ after: (ms, then) => { const j = { at: at + ms, then }; jobs.push(j); return () => { jobs = jobs.filter((x) => x !== j); }; }, now: () => at, reads: () => reads, aloud: (t, atOnce) => heard.push(atOnce ? `!${t}` : t) });
  const wait = (ms: number) => { const to = at + ms; for (;;) { const j = jobs.filter((x) => x.at <= to).sort((a, b) => a.at - b.at)[0]; if (!j) break; jobs = jobs.filter((x) => x !== j); at = j.at; j.then(); } at = to; };
  return { says, heard, wait, text: () => says.now?.text ?? null, jobs: () => jobs.length };
}
const undo = (text: string, does = () => {}): Message => ({ text, act: { says: 'Undo', do: does } });
const LOST: Message = { text: "movo doesn't answer", sub: 'Tries again in 8 seconds', sign: 'wifioff', tone: 'need' }, FOUND: Message = { text: 'Connected again', sign: 'checkcircle', tone: 'ready' };

describe('how long it is there', () => {
  test('at least 3.2 seconds, 6 with a button, longer for a longer sentence, 15 with a screen reader', () => {
    expect(long({ text: 'Link turned off' })).toBe(3200);
    expect(long(undo('Link turned off'))).toBe(6000);
    expect(long({ text: 'x'.repeat(100) })).toBe(6500);
    expect(long(undo('Link turned off'), true)).toBe(15_000);
  });
  test('it goes by itself, and nothing is left running', () => {
    const r = room(); r.says.say({ text: 'Sent' }); r.wait(3199); expect(r.text()).toBe('Sent'); r.wait(1); expect(r.text()).toBe(null); expect(r.jobs()).toBe(0);
  });
  test('it waits while a pointer is on it, and has a moment left afterwards', () => {
    const r = room(); r.says.say({ text: 'Sent' }); r.wait(3000); r.says.hold(true); r.wait(60_000); expect(r.text()).toBe('Sent');
    r.says.hold(false); r.wait(1499); expect(r.text()).toBe('Sent'); r.wait(1); expect(r.text()).toBe(null);
  });
});

describe('only ever one', () => {
  test('the newest takes the place, with its own time', () => {
    const r = room(); r.says.say({ text: 'One' }); const n = r.says.now!.n; r.wait(3000); r.says.say({ text: 'Two' }); expect(r.text()).toBe('Two'); expect(r.says.now!.n).not.toBe(n); r.wait(3100); expect(r.text()).toBe('Two'); r.wait(100); expect(r.text()).toBe(null);
  });
  test('one with Undo is not pushed away by one without: that one waits', () => {
    const r = room(); r.says.say(undo('Andor is off this row')); r.says.say({ text: 'Past Lives is here' }); expect(r.text()).toBe('Andor is off this row'); r.wait(6000); expect(r.text()).toBe('Past Lives is here'); r.wait(3200); expect(r.text()).toBe(null);
  });
  test('another one with Undo takes its place', () => {
    const r = room(); r.says.say(undo('Andor is off this row')); r.says.say(undo('Dune is off this row')); expect(r.text()).toBe('Dune is off this row'); r.wait(6000); expect(r.text()).toBe(null);
  });
  test('one that has time takes nobody\'s place', () => {
    const r = room(); r.says.say({ text: 'One' }); r.says.say({ text: 'Dune is here', later: true }); expect(r.text()).toBe('One'); r.wait(3200); expect(r.text()).toBe('Dune is here');
  });
});

describe('Undo', () => {
  test('it happens once, and the message goes', () => {
    let times = 0; const r = room(); r.says.say(undo('Off', () => times++)); r.says.press(); r.says.press(); expect(times).toBe(1); expect(r.text()).toBe(null); expect(r.jobs()).toBe(0);
  });
  test('the one that waited comes then', () => {
    const r = room(); r.says.say(undo('Off')); r.says.say({ text: 'Dune is here' }); r.says.press(); expect(r.text()).toBe('Dune is here');
  });
  test('what Undo says itself stays there', () => {
    const r = room(); r.says.say(undo('Off', () => r.says.say({ text: "movo couldn't do that", tone: 'fail' }))); r.says.press(); expect(r.text()).toBe("movo couldn't do that"); r.wait(3200); expect(r.text()).toBe(null);
  });
  test('without a button a press does nothing', () => { const r = room(); r.says.say({ text: 'Sent' }); r.says.press(); expect(r.text()).toBe('Sent'); });
});

describe('movo doesn\'t answer', () => {
  test('it stays until movo answers, and then it says so and goes', () => {
    const r = room(); r.says.stays(LOST); r.wait(600_000); expect(r.text()).toBe(LOST.text); r.says.stays(null, FOUND); expect(r.text()).toBe('Connected again'); r.wait(3200); expect(r.text()).toBe(null);
  });
  test('never two: another one takes its place for a moment, then it is back', () => {
    const r = room(); r.says.stays(LOST); r.says.say({ text: 'One' }); expect(r.text()).toBe('One'); r.wait(3200); expect(r.text()).toBe(LOST.text); expect(r.says.now!.stays).toBe(true);
  });
  test('it waits for one that is there already', () => {
    const r = room(); r.says.say(undo('Off')); r.says.stays(LOST); expect(r.text()).toBe('Off'); r.wait(6000); expect(r.text()).toBe(LOST.text);
  });
  test('the seconds change its words, and it is still the same one', () => {
    const r = room(); r.says.stays(LOST); const n = r.says.now!.n; r.says.stays({ ...LOST, sub: 'Tries again in 7 seconds' }); expect(r.says.now!.n).toBe(n); expect(r.says.now!.sub).toBe('Tries again in 7 seconds');
  });
  test('"Connected again" doesn\'t cut Undo short', () => {
    const r = room(); r.says.stays(LOST); r.says.say(undo('Off')); r.says.stays(null, FOUND); expect(r.text()).toBe('Off'); r.wait(6000); expect(r.text()).toBe('Connected again'); r.wait(3200); expect(r.text()).toBe(null);
  });
  test('where the page says it itself, it goes without a word', () => { const r = room(); r.says.stays(LOST); r.says.stays(null); expect(r.text()).toBe(null); r.says.stays(null, FOUND); expect(r.text()).toBe(null); });
});

describe('a screen reader', () => {
  test('hears each sentence once, and Undo only where there is one', () => {
    const r = room(true); r.says.say(undo('Off this row')); r.says.say({ text: 'Dune is here' }); r.wait(15_000); expect(r.heard).toEqual(['Off this row. Undo', 'Dune is here']);
  });
  test('what went wrong doesn\'t wait', () => { const r = room(true); r.says.say({ text: "movo couldn't save that", tone: 'fail', act: { says: 'Try again', do: () => {} } }); expect(r.heard).toEqual(["!movo couldn't save that. Try again"]); });
  test('the seconds are never read out, and coming back isn\'t news', () => {
    const r = room(true); r.says.stays(LOST); r.says.stays({ ...LOST, sub: 'Trying now' }); r.says.say({ text: 'One' }); r.wait(15_000); expect(r.text()).toBe(LOST.text); r.says.stays({ ...LOST, text: 'No network' }); expect(r.heard).toEqual([LOST.text, 'One', 'No network']);
  });
  test('the one that stays is heard too when it had to wait', () => { const r = room(true); r.says.say(undo('Off')); r.says.stays(LOST); expect(r.heard).toEqual(['Off. Undo']); r.wait(15_000); expect(r.heard).toEqual(['Off. Undo', LOST.text]); });
});

test('a message that is no longer true is taken away, and only that one', () => {
  const r = room(), off = r.says.say(undo('Off')), waits = r.says.say({ text: 'One' }); r.says.say({ text: 'Two' });
  waits(); off(); expect(r.text()).toBe('Two'); off(); waits(); expect(r.text()).toBe('Two');
  r.wait(60_000); off(); expect(r.text()).toBe(null); expect(r.jobs()).toBe(0);
});
test('what somebody did goes with them, and only that movo is away stays', () => {
  const r = room(); r.says.say(undo('Off')); r.says.say({ text: 'One' }); r.says.clear(); expect(r.text()).toBe(null); expect(r.jobs()).toBe(0); r.wait(60_000); expect(r.text()).toBe(null);
  r.says.stays(LOST); r.says.say(undo('Off')); r.says.say({ text: 'One' }); r.says.clear(); expect(r.text()).toBe(LOST.text); r.wait(60_000); expect(r.text()).toBe(LOST.text);
});

test('a long name is cut between two words, and never the end of the sentence', () => {
  expect(short('Andor')).toBe('Andor');
  expect(short('The Assassination of Jesse James by the Coward Robert Ford')).toBe('The Assassination of Jesse…');
  expect(short('Donaudampfschifffahrtsgesellschaftskapitän')).toBe('Donaudampfschifffahrtsgesell…');
  expect(short('Dr. Strangelove or: How I Learned to Stop Worrying')).toBe('Dr. Strangelove or: How I…');
});

test('movo says why only where it knows it', () => {
  const e = (code: string, text: string) => Object.assign(new Error(text), { code });
  expect(tellsWhy(e('full', 'There is no room left on the disk.'))).toBe(true);
  // What the server says when it broke (Host.cs), what the app says about an answer that isn't movo's, and nobody there
  for (const code of ['broke', 'unknown', 'offline']) expect(tellsWhy(e(code, "movo couldn't do that. Its log says more."))).toBe(false);
  expect(tellsWhy(e('full', ''))).toBe(false);
  expect(tellsWhy(new Error('undefined is not a function'))).toBe(false);
});
