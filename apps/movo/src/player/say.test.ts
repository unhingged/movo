import { expect, mock, test } from 'bun:test';

mock.module('../api/device', () => ({ DEVICE: { kind: 'iphone', tv: false, tablet: false } }));
const { how, says, smaller, sound } = await import('./choices'), { tell } = await import('./wrong');
const film = (more: object) => ({ how: 'asIs', why: [], facts: ['1080p', 'HDR', '5.1'], ...more }) as never, at = { name: 'Heat', at: 3842, runs: false, smaller: true };

test('every failure has a title, a sentence and a button that helps', () => {
  for (const kind of ['gone', 'slow', 'thin', 'line', 'busy', 'colours', 'broken'] as const) for (const small of [true, false]) {
    const t = tell({ kind }, { ...at, smaller: small });
    expect(t.title.length).toBeGreaterThan(5); expect(t.text.join(' ')).toMatch(/\.$/); expect(t.main.text.length).toBeGreaterThan(3); expect(`${t.title} ${t.text.join(' ')}`).not.toMatch(/undefined|null|—|error/i);
    // Nobody is offered a smaller picture when there is none
    if (!small) expect(t.main.does).not.toBe('smaller');
  }
});
test('says where the place is kept, and names whoever can help', () => {
  expect(tell({ kind: 'line' }, at).text[0]).toBe('Your place is kept, at 1:04:02. It goes on by itself as soon as movo answers.');
  expect(tell({ kind: 'line' }, { ...at, at: 0 }).text[0]).toBe('It goes on by itself as soon as movo answers.');
  expect(tell({ kind: 'gone' }, at).text).toEqual(["movo knows Heat, but can't open its file any more. Perhaps the disk is off, or somebody moved it.", 'Whoever runs movo can see in Health what is wrong.']);
  expect(tell({ kind: 'gone' }, { ...at, who: 'Nora and Sam' }).text[1]).toBe('Nora and Sam can see in Health what is wrong.');
  expect(tell({ kind: 'gone' }, { ...at, runs: true, who: 'Nora' }).text[1]).toBe('Health says more about it.');
  expect(tell({ kind: 'slow' }, at).text).toEqual(['It converts the film while you watch, and that takes longer than the film runs.', 'A smaller picture is less work.']);
  expect(tell({ kind: 'colours', says: 'movo says this.' }, at).text).toEqual(['movo says this.']);
});
test('always offers the next smaller picture', () => { expect([0, 8000, 4000, 1500].map((m) => smaller(m))).toEqual([4000, 4000, 1500, null]); });
test('says how it plays', () => {
  expect(how(film({}), 0)).toEqual({ word: 'As it is.', text: 'This phone can play the file, so the server only sends it.' });
  expect(how(film({ how: 'convert', why: ["This screen can't play HEVC."] }), 0)).toEqual({ word: 'Converted.', text: "This phone can't play HEVC." });
  expect(how(film({ how: 'convert', why: ['x'] }), 4000).text).toBe('You chose a smaller picture, so the server makes it while you watch.');
  expect(says(0, film({}))).toBe('1080p, HDR'); expect(says(0, film({ rate: 8000 }))).toBe('1080p, HDR. 3.6 GB an hour'); expect(says(4000, null)).toBe('720p. 1.8 GB an hour');
});
test('the language is the name, the rest stands under it', () => { expect(sound({ name: 'English, DTS 5.1, commentary' } as never)).toEqual({ name: 'English', says: 'DTS 5.1, commentary' }); });
test('an HDR film on a screen without it: the row that is ticked says what plays', () => {
  const f = film({ how: 'convert', why: ["This screen can't show HDR, so movo turns it into a normal picture.", 'The picture gets smaller, so that it comes through a slower line.'], facts: ['4K', 'Dolby Vision', '5.1'], rate: 20_000 });
  // Asked for as "Small" by the app itself, so nobody is told that they chose it
  expect(how(f, 4000, true)).toEqual({ word: 'Converted.', text: "This phone can't show HDR, so movo turns it into a normal picture." }); expect(says(4000, f, 'made')).toBe('720p. 1.8 GB an hour');
  expect(how(f, 4000).text).toBe('You chose a smaller picture, so the server makes it while you watch.');
  // Made anew it is 1080p at most, and nobody knows how much an hour of it needs. Copied it stays as large as it is
  expect(says(0, f, 'made')).toBe('1080p, without HDR'); expect(says(0, f, 'copied')).toBe('4K, without HDR. 9.0 GB an hour'); expect(says(0, f)).toBe('4K, Dolby Vision. 9.0 GB an hour');
});
