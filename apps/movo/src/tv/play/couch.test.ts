import { describe, expect, test } from 'bun:test';
import { Couch, even, far, pace, step, type Film, type Hands, type Key } from './couch';

/* The same keys as in the drawing (prototype/player.html, a TV, New), and what it answered there. u d l r o b p: the remote. r:1500 holds it so long, w900 waits. */
const KEYS: Record<string, Key> = { u: 'up', d: 'down', l: 'left', r: 'right', o: 'ok', b: 'back', p: 'play' };
const FILM: Film = { at: 3900, length: 10140, runs: true, waits: false, ended: false, wrong: 0, intro: false, credits: false, next: false, later: null, words: true, help: true, series: false,
  shelf: { all: even(['part:0', 'part:1860', 'part:2640', 'part:4500', 'part:6720']), now: 'part:2640' }, menu: null };
const SUBS: Film['menu'] = { all: ['sub:', 'sub:en', 'sub:hu', 'finds'].map((id) => even([id])).concat([even(['size:small', 'size:normal', 'size:large']), even(['dress:box', 'dress:shadow', 'dress:yellow']), [{ id: 'move:-1', x: 0, w: 0.24 }, { id: 'move:1', x: 0.785, w: 0.215 }]]), now: 'sub:en' };
const SOUND: Film['menu'] = { all: [...['sound:s1', 'sound:s2', 'sound:s3'].map((id) => even([id])), even(['even:off', 'even:little', 'even:lot'])], now: 'sound:s1' };
const SPEED: Film['menu'] = { all: [even(['rate:0.75', 'rate:1', 'rate:1.25', 'rate:1.5']), ...['most:0', 'most:8000', 'most:4000'].map((id) => even([id]))], now: 'rate:1' };
const EPISODE: Partial<Film> = { at: 1260, length: 2760, next: true, series: true, shelf: { all: even(['ep:3', 'ep:4', 'ep:5', 'later']), now: 'ep:4' } };

/** A living room: a film that runs by itself, a clock that only goes when somebody waits, and what was asked of the player. */
function room(more: Partial<Film> = {}, begins = false) {
  let now = 0, id = 0, film = { ...FILM, ...more }, subs = SUBS;
  const timers = new Map<number, { at: number; does: () => void }>(), did: string[] = [];
  const note = (s: string) => { did.push(s); };
  const hands: Hands = {
    play: () => { film.runs = true; film.ended = false; }, pause: () => { film.runs = false; }, seek: (to) => { film.at = to; }, lend: (to) => note(`lend ${to}`), skip: () => { note('skip'); film.intro = false; }, next: () => note('next'), ask: () => { note('ask'); film.later = { ask: false }; }, close: () => note('close'), say: (s) => note(`says ${s}`), series: () => { note('series'); return film.runs; },
    choose: (c) => { note(c); if (c === 'finds') subs = { all: [...SUBS!.all.slice(0, 3), ...['find:de', 'find:fr'].map((x) => even([x])), ...SUBS!.all.slice(4)], now: 'sub:en' }; if (c === 'find:de') subs = { ...subs!, all: subs!.all.filter((l) => l[0]!.id !== c) }; if (c === 'later') film.shelf = { ...film.shelf!, all: film.shelf!.all.filter((x) => x.id !== 'later') }; return c.startsWith('part:') || c.startsWith('most:'); },
  };
  const c = new Couch(hands, () => {}, { now: () => now, after: (ms, does) => { timers.set(++id, { at: now + ms, does }); return id; }, stop: (t) => { timers.delete(t as number); } });
  const see = () => { film.menu = c.panel === 'speed' ? SPEED : c.panel === 'sound' ? SOUND : c.panel === 'subs' ? subs : null; c.see({ ...film }, hands); };
  const wait = (ms: number) => { const to = now + ms; for (;;) { const t = [...timers].filter(([, x]) => x.at <= to).sort((a, b) => a[1].at - b[1].at)[0]; if (!t) break; if (film.runs) film.at += (t[1].at - now) / 1000; now = t[1].at; timers.delete(t[0]); t[1].does(); see(); } if (film.runs) film.at += (to - now) / 1000; now = to; see(); };
  if (begins) c.begin();
  see();
  const say = () => `${film.runs ? '' : 'paused '}${c.rest ? 'rest ' : ''}${c.ui ? 'ui ' : ''}${c.panel ? `${c.panel} ` : ''}${c.run ? 'strip ' : ''}${c.on ?? '-'}`;
  const press = (keys: string) => keys.split(' ').map((k) => {
    if (k[0] === 'w') { wait(+k.slice(1)); return say(); }
    const [key = '', ms] = k.split(':');
    if (ms) { c.key(KEYS[key]!, 'held'); see(); for (let t = 0; t < +ms; t += 110) { wait(110); c.key(KEYS[key]!, 'held'); see(); } const held = say(); c.key(KEYS[key]!, 'let'); see(); return `${held} > ${say()}`; }
    c.key(KEYS[key]!); see(); wait(280); return say();
  });
  return { c, did, press, say, wait, film: () => film, set: (to: Partial<Film>) => { film = { ...film, ...to }; see(); } };
}
/** Everything a key says, one after the other */
const walk = (more: Partial<Film>, keys: string, ...said: string[]) => { const r = room(more); expect(r.press(keys)).toEqual(said); return r; };

describe('the film alone', () => {
  test('up and down bring the buttons, and they go by themselves', () => { walk({}, 'u w3400 d w3000 b', 'ui bar', '-', 'ui bar', 'ui bar', '-'); });
  test('OK pauses and goes on', () => { const r = walk({}, 'o w900 o w4000', 'paused ui bar', 'paused ui bar', 'ui bar', '-'); expect(r.c.sign?.runs).toBe(true); });
  test('the play key does so everywhere', () => { walk({}, 'p p u r p', 'paused ui bar', 'ui bar', 'ui t:subs', 'ui t:sound', 'paused ui bar'); });
  test('ten seconds, first without anything over the film', () => {
    const r = walk({}, 'l w1300 l l l w2000', '-', '-', '-', 'ui strip -', 'ui strip -', 'ui bar');
    expect(Math.round(r.film().at)).toBe(3900 - 40 + 4);
  });
  test('every ten seconds keep the buttons, and so do the small pictures when they go', () => { walk({}, 'u w3000 r w3000 w700', 'ui bar', 'ui bar', 'ui bar', 'ui bar', '-'); walk({}, 'l l w1300 w3000 w700', '-', 'ui strip -', 'ui bar', 'ui bar', '-'); });
  test('they add up while somebody goes on', () => { const r = room(); r.press('l l l'); expect(r.c.jump?.text).toBe('30 seconds back'); r.press('r'); expect(r.c.jump?.text).toBe('10 seconds on'); });
  test('Back leaves', () => { expect(walk({}, 'b', '-').did).toEqual(['close']); });
  test('Back takes the buttons first', () => { expect(walk({}, 'u b b', 'ui bar', '-', '-').did).toEqual(['close']); });
  test('it begins with the buttons for a moment', () => { const r = room({}, true); expect(r.say()).toBe('ui bar'); r.wait(3700); expect(r.say()).toBe('-'); });
  test('played from elsewhere after a pause, they leave too', () => { const r = room(); r.press('o w5000'); r.set({ runs: true }); expect(r.say()).toBe('ui bar'); r.wait(3700); expect(r.say()).toBe('-'); });
  test('they stay while nothing comes', () => { const r = room({ waits: true }, true); r.wait(5000); expect(r.say()).toBe('ui bar'); r.set({ waits: false }); r.wait(1100); expect(r.say()).toBe('-'); });
});

describe('the round buttons', () => {
  test('up from the bar, along the three and back', () => { walk({}, 'u u r r r l l l d', 'ui bar', 'ui t:subs', 'ui t:sound', 'ui t:speed', 'ui t:speed', 'ui t:sound', 'ui t:subs', 'ui t:subs', 'ui bar'); });
  test('a series has the same', () => { walk(EPISODE, 'u u r r r', 'ui bar', 'ui t:subs', 'ui t:sound', 'ui t:speed', 'ui t:speed'); });
  test('each has a menu of its own, and Back gives the choice back to it', () => {
    walk({}, 'u u o b r o b r o b b', 'ui bar', 'ui t:subs', 'ui subs sub:en', 'ui t:subs', 'ui t:sound', 'ui sound sound:s1', 'ui t:sound', 'ui t:speed', 'ui speed rate:1', 'ui t:speed', '-');
  });
});

describe('a menu', () => {
  test('through all of the subtitles', () => { walk({}, 'u u o u u d d d d l r o d d d', 'ui bar', 'ui t:subs', 'ui subs sub:en', 'ui subs sub:', 'ui subs sub:', 'ui subs sub:en', 'ui subs sub:hu', 'ui subs finds', 'ui subs size:normal', 'ui subs size:small', 'ui subs size:normal', 'ui subs size:normal', 'ui subs dress:shadow', 'ui subs move:-1', 'ui subs move:-1'); });
  test('through the sound', () => { walk({}, 'u u r o d d u l r', 'ui bar', 'ui t:subs', 'ui t:sound', 'ui sound sound:s1', 'ui sound sound:s2', 'ui sound sound:s3', 'ui sound sound:s2', 'ui sound sound:s2', 'ui sound sound:s2'); });
  // A step stays there: whoever chose it wants to hear the next one too
  test('and how even it is', () => { const r = room(); r.press('u u r o d d d r o l o d u'); expect(r.say()).toBe('ui sound sound:s3'); expect(r.did).toEqual(['even:lot', 'even:little']); });
  test('speed stays there, another size shows the film', () => { walk({}, 'u u r r o r r l o d d u u o d d o', 'ui bar', 'ui t:subs', 'ui t:sound', 'ui t:speed', 'ui speed rate:1', 'ui speed rate:1.25', 'ui speed rate:1.5', 'ui speed rate:1.25', 'ui speed rate:1.25', 'ui speed most:0', 'ui speed most:8000', 'ui speed most:0', 'ui speed rate:1', 'ui speed rate:1', 'ui speed most:0', 'ui speed most:8000', 'ui bar'); });
  test('another language, and what stands there afterwards', () => { walk({}, 'u u o d d o o u', 'ui bar', 'ui t:subs', 'ui subs sub:en', 'ui subs sub:hu', 'ui subs finds', 'ui subs find:de', 'ui subs find:fr', 'ui subs sub:hu'); });
  test('it never goes by itself', () => { const r = room(); r.press('u u o'); r.wait(20_000); expect(r.say()).toBe('ui subs sub:en'); });
});

describe('below the bar', () => {
  test('down from the bar to the chapters, up to their word, and up to the bar', () => { walk({}, 'u d r l l l u u u d', 'ui bar', 'ui eps part:2640', 'ui eps part:4500', 'ui eps part:2640', 'ui eps part:1860', 'ui eps part:0', 'ui eps w:eps', 'ui bar', 'ui t:subs', 'ui bar'); });
  test('from word to word what stands below goes along', () => { walk({}, 'u d u l l d d u r d', 'ui bar', 'ui eps part:2640', 'ui eps w:eps', 'ui info w:info', 'ui info w:info', 'ui info first', 'ui info first', 'ui info w:info', 'ui eps w:eps', 'ui eps part:2640'); });
  test('the next episode is a word of its own, and what is open stays open', () => { const r = walk(EPISODE, 'u d u r r l r o', 'ui bar', 'ui eps ep:4', 'ui eps w:eps', 'ui eps w:next', 'ui eps w:next', 'ui eps w:eps', 'ui eps w:next', 'ui eps w:next'); expect(r.did).toEqual(['next']); });
  test('from there down leads back to the one that plays', () => { walk(EPISODE, 'u d r u r d', 'ui bar', 'ui eps ep:4', 'ui eps ep:5', 'ui eps w:eps', 'ui eps w:next', 'ui eps ep:4'); });
  test('OK on the word that is open closes it', () => { walk({}, 'u d u o', 'ui bar', 'ui eps part:2640', 'ui eps w:eps', 'ui bar'); walk({}, 'u d u l o', 'ui bar', 'ui eps part:2640', 'ui eps w:eps', 'ui info w:info', 'ui bar'); });
  test('down does nothing there, Back closes it, then the buttons', () => { walk({}, 'u d d b b', 'ui bar', 'ui eps part:2640', 'ui eps part:2640', 'ui bar', '-'); walk({}, 'u d u l b', 'ui bar', 'ui eps part:2640', 'ui eps w:eps', 'ui info w:info', 'ui bar'); });
  test('from the beginning is in Info, and shows the film', () => { const r = walk({}, 'u d u l d o', 'ui bar', 'ui eps part:2640', 'ui eps w:eps', 'ui info w:info', 'ui info first', 'ui bar'); expect(Math.round(r.film().at)).toBe(0); });
  test('a chapter shows the film from there', () => { const r = walk({}, 'u d r o', 'ui bar', 'ui eps part:2640', 'ui eps part:4500', 'ui bar'); expect(r.did).toEqual(['part:4500']); });
  test('asking for a season leaves the focus on the one that plays', () => { walk(EPISODE, 'u d r r r o', 'ui bar', 'ui eps ep:4', 'ui eps ep:5', 'ui eps later', 'ui eps later', 'ui eps ep:4'); });
  test('an episode leads to its series from there too', () => {
    const r = walk(EPISODE, 'u d u l d d d u u d d l r o', 'ui bar', 'ui eps ep:4', 'ui eps w:eps', 'ui info w:info', 'ui info first', 'ui info series', 'ui info series', 'ui info first', 'ui info w:info', 'ui info first', 'ui info series', 'ui info series', 'ui info series', '-');
    expect(r.did).toEqual(['series']); expect(Math.round(r.film().at)).toBeGreaterThan(1259);
  });
  test('if its page lies there already, everything stays as it is until the film is gone', () => { walk({ ...EPISODE, runs: false }, 'u d u l d d o', 'paused ui bar', 'paused ui eps ep:4', 'paused ui eps w:eps', 'paused ui info w:info', 'paused ui info first', 'paused ui info series', 'paused ui info series'); });
  test('a film without chapters has only Info', () => { walk({ shelf: null }, 'u d d u r u', 'ui bar', 'ui info first', 'ui info first', 'ui info w:info', 'ui info w:info', 'ui bar'); });
  test('it never goes by itself', () => { const r = room(); r.press('u d'); r.wait(20_000); expect(r.say()).toBe('ui eps part:2640'); });
  test('holding a key goes from word to word, and never further than the word', () => { walk(EPISODE, 'u d u l:400', 'ui bar', 'ui eps ep:4', 'ui eps w:eps', 'ui info w:info > ui info w:info'); walk({}, 'u d u:400', 'ui bar', 'ui eps part:2640', 'ui eps w:eps > ui eps w:eps'); });
});

describe('running through the film', () => {
  test('faster and faster', () => { expect([0, 1.3, 3, 6].map((s) => pace(s)[1])).toEqual([10, 30, 60, 180]); });
  test('letting go lands there and goes on', () => { const r = walk({}, 'r:1500', 'paused ui strip - > ui bar'); expect(r.film().at).toBeGreaterThan(3980); });
  test('Back while it runs changes nothing', () => {
    const r = room(); r.c.key('right', 'held'); r.wait(1500); r.c.key('back'); expect(r.say()).toBe('ui bar'); expect(Math.round(r.film().at)).toBe(3900); r.c.key('right', 'let'); expect(Math.round(r.film().at)).toBe(3900);
  });
  test('a paused film stays paused', () => { walk({ runs: false }, 'l:600', 'paused ui strip - > paused ui bar'); });
  test('on a button it walks along the buttons', () => { walk({}, 'u u r:700', 'ui bar', 'ui t:subs', 'ui t:speed > ui t:speed'); });
  test('it ends at the ends', () => { const r = room(); r.press('l:15000'); expect(Math.round(r.film().at)).toBe(0); });
});

describe('what comes by itself', () => {
  test('OK skips the intro, and nothing else is on the screen', () => { expect(walk({ intro: true }, 'w10 o', 'skip', '-').did).toEqual(['skip']); });
  test('with the buttons it waits above them', () => { walk({ intro: true }, 'u r d b b b', 'ui bar', 'ui bar', 'ui eps part:2640', 'ui bar', 'skip', 'skip'); });
  test('up from the buttons leads to it', () => { walk({ intro: true }, 'u u u d', 'ui bar', 'ui t:subs', 'ui skip', 'ui t:subs'); });
  test('from the buttons to what is nearest in the card, and back', () => { const at = (more: Partial<Film>, keys: string, ...said: string[]) => { const r = room({ ...EPISODE, credits: true, ...more }); r.c.key('up'); r.wait(10); expect(r.press(keys)).toEqual(said); }; at({}, 'u u l r d', 'ui t:subs', 'ui stay', 'ui on', 'ui stay', 'ui t:sound'); at({ next: false, later: { ask: true } }, 'u u l', 'ui t:subs', 'ui stay', 'ui ask'); });
  test('left on it still goes ten seconds', () => { walk({ intro: true }, 'l w400', 'skip', 'skip'); });
  test('the next episode: watch, wait', () => { const r = walk({ ...EPISODE, credits: true }, 'r l b w300 u', 'stay', 'on', '-', '-', 'ui bar'); expect(r.c.stays).toBe(true); });
  test('Wait is a button too, and then only one is left', () => { const r = walk({ ...EPISODE, credits: true }, 'l w200 r o w300', 'on', 'on', 'stay', '-', '-'); expect(r.did).toEqual([]); expect(r.c.card).toBe('next'); });
  test('nothing is chosen while the pictures run, and the card is chosen again after them', () => { walk({ ...EPISODE, credits: true }, 'l l w1600', 'on', 'ui strip -', 'ui on'); });
  test('it begins after ten seconds', () => { const r = room({ ...EPISODE, credits: true }); for (let i = 0; i < 9; i++) r.c.beat(); expect(r.did).toEqual([]); expect(r.c.left).toBe(1); r.c.beat(); expect(r.did).toEqual(['next']); });
  test('not while it is paused, chosen from or asked to wait', () => { const r = room({ ...EPISODE, credits: true }); r.press('p'); r.c.beat(); expect(r.c.left).toBe(10); r.press('p b'); r.c.beat(); expect(r.c.left).toBe(10); });
  test('going back into the episode begins it anew', () => { const r = room({ ...EPISODE, credits: true }); r.press('b'); r.set({ credits: false }); r.set({ credits: true }); expect(r.c.stays).toBe(false); expect(r.say()).toBe('on'); });
  test('the next one that isn\'t here', () => { expect(walk({ ...EPISODE, next: false, credits: true, later: { ask: true } }, 'r l o o u', 'stay', 'ask', 'stay', '-', 'ui bar').did).toEqual(['ask']); });
  test('Back answers it, and the next one leaves', () => { expect(walk({ ...EPISODE, next: false, credits: true, later: { ask: true } }, 'b b', '-', '-').did).toEqual(['close']); });
  test('the end: the next one, or it closes, but not over a question', () => {
    const at = (more: Partial<Film>) => { const r = room({ ...EPISODE, credits: true, ended: true, ...more }); r.c.beat(); return r.did.join(); };
    expect(at({})).toBe('next'); expect(at({ next: false })).toBe('close'); expect(at({ next: false, later: { ask: true } })).toBe('');
  });
});

describe('paused for a while', () => {
  test('nine seconds without a key', () => { walk({}, 'o w8600 w300', 'paused ui bar', 'paused ui bar', 'paused rest ui bar'); });
  test('letting go of a key doesn\'t count, pressing one does', () => { const r = room(); r.press('o w5000'); r.c.key('ok', 'let'); r.wait(4000); expect(r.c.rest).toBe(true); const s = room(); s.press('o w5000 u w8000'); expect(s.c.rest).toBe(false); s.wait(1000); expect(s.c.rest).toBe(true); });
  test('OK goes on, whatever was chosen before', () => { walk({}, 'o u r w9000 o', 'paused ui bar', 'paused ui t:subs', 'paused ui t:sound', 'paused rest ui t:sound', 'ui bar'); });
  test('other keys only bring the buttons back', () => { walk({}, 'o w9100 l w9100 u', 'paused ui bar', 'paused rest ui bar', 'paused ui bar', 'paused rest ui bar', 'paused ui bar'); });
  test('Back leaves', () => { expect(walk({}, 'o w9100 b', 'paused ui bar', 'paused rest ui bar', 'paused ui bar').did).toEqual(['close']); });
  test('not over an open panel', () => { const r = room(); r.press('o u r o'); r.wait(12_000); expect(r.c.rest).toBe(false); });
});

describe('from elsewhere', () => {
  test('somebody plays it from the phone while the large title is there', () => { const r = room(); r.press('o w9100'); expect(r.c.rest).toBe(true); r.set({ runs: true }); expect(r.c.rest).toBe(false); r.wait(3700); expect(r.say()).toBe('-'); });
  test('somebody pauses it there, and nobody comes back', () => { const r = room(); r.set({ runs: false }); r.wait(9100); expect(r.c.rest).toBe(true); });
  test('a screen reader keeps the buttons, and Back leaves at once', () => { const r = room({}, true); r.c.reads = true; r.wait(20_000); expect(r.say()).toBe('ui bar'); r.press('b'); expect(r.did).toEqual(['close']); });
  test('keys that only some remotes have', () => { const r = room(); r.c.ride(1); r.wait(1000); expect(r.say()).toBe('paused ui strip -'); r.c.ride(1); expect(r.say()).toBe('ui bar'); expect(r.film().at).toBeGreaterThan(3950); r.c.again(); r.wait(10); expect(Math.round(r.film().at)).toBe(0); });
});

describe('without subtitles', () => {
  test('going back brings them until one is there again, and says so once', () => { const r = room({ words: false }); r.press('l'); expect(r.did).toEqual(['lend 3900', 'says With subtitles until you are back there']); expect(r.c.lends).toBe(true); r.wait(3500); r.press('l'); expect(r.did.filter((x) => x.startsWith('says'))).toHaveLength(1); r.wait(20_000); expect(r.c.lends).toBe(false); });
  test('nothing is promised where there are none', () => { const r = room({ words: false, help: false }); r.press('l'); expect(r.did).toEqual([]); });
});

describe('something is wrong', () => {
  test('two buttons, and Back leaves', () => { expect(walk({ wrong: 2 }, 'l r u d l o r b', 'main', 'second', 'second', 'second', 'main', 'main', 'second', 'second').did).toEqual(['main', 'close']); });
  test('when it is over by itself, the buttons leave as ever', () => { const r = room(); r.press('u'); r.set({ wrong: 2 }); r.wait(9000); r.set({ wrong: 0 }); expect(r.say()).toBe('ui bar'); r.wait(3700); expect(r.say()).toBe('-'); });
  test('it takes the focus from everything', () => { const r = room(); r.press('u u r o'); r.set({ wrong: 2 }); expect(r.c.on).toBe('main'); });
});

test('how far it went, in words', () => { expect([10, -30, 60, -70, 130].map(far)).toEqual(['10 seconds on', '30 seconds back', '1 min on', '1 min 10 s back', '2 min 10 s on']); });
test('nothing beyond the last line', () => { expect(step([even(['a', 'b'])], 'b', 'right')).toBe(null); expect(step([even(['a', 'b'])], 'b', 'down')).toBe(null); expect(step([even(['a'])], 'gone', 'up')).toBe(null); });
