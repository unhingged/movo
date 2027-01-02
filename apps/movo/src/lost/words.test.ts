import { expect, test } from 'bun:test';
import type { Cause } from '../api/lost';
import { homeOf, noteOf, place, reasonOf, secondsSay, typed, wordsOf, type About } from './words';

const x: About = { cause: 'off', phase: 'rest', home: 'Maple Street', at: '192.168.1.20', near: true, noun: 'phone', run: true }, plain = (s: string) => s.replace(/\u2060/g, '');
const ALL: Cause[] = ['off', 'vpn', 'net', 'moved', 'down', 'start', 'stuck', 'cert', 'stranger', 'block'];

test('step by step, as in the drawing', () => {
  expect(wordsOf({ ...x, phase: 'mark' }, true).title).toBe('');
  expect(wordsOf({ ...x, phase: 'say' }, true)).toEqual({ title: 'Connecting to Maple Street', text: '192.168.1.20', now: null, main: null });
  expect(wordsOf({ ...x, phase: 'why' }, true)).toMatchObject({ title: 'No answer yet', now: 'Still trying', main: null });
  expect(wordsOf(x, true)).toEqual({ title: "Maple Street doesn't answer", text: "192.168.1.20 only works at home or through a VPN. If you use a VPN, check that it's on. At home, check the computer movo runs on.", now: null, main: 'try' });
});
test('what one can do about it', () => {
  const main = (cause: Cause, look = true) => wordsOf({ ...x, cause }, look).main;
  expect(ALL.map((c) => main(c))).toEqual(['try', 'try', 'look', 'address', 'try', null, 'try', 'try', 'try', 'settings']);
  // Nothing was kept, so there is nothing to look at
  expect(main('net', false)).toBe('try');
  // Before it rests, only what isn't "try again"
  expect([wordsOf({ ...x, cause: 'moved', phase: 'why' }, true).main, wordsOf({ ...x, cause: 'down', phase: 'why' }, true).main]).toEqual(['address', null]);
});
test('no device knows where it is, and nobody is named', () => {
  for (const cause of ALL) for (const run of [true, false]) for (const noun of ['phone', 'iPad', 'TV'] as const) for (const near of [true, false]) {
    const said = plain(`${wordsOf({ ...x, cause, run, noun, near }, true).title} ${reasonOf({ ...x, cause, run, noun, near })}`);
    expect(said).not.toMatch(/you are at home|is at home|you're at home|undefined|—|  /i);
    if (!run) expect(said).not.toMatch(/start movo there|check the computer movo|its log|renew/i);
    // An address from the internet isn't one that only works at home
    if (!near && cause !== 'vpn') expect(said).not.toMatch(/only works at home/);
  }
});
test('names and addresses', () => {
  expect([homeOf('Home'), homeOf(undefined), homeOf(''), homeOf('Maple Street')]).toEqual(['movo', 'movo', 'movo', 'Maple Street']);
  expect([place('http://192.168.1.20:6686'), place('http://192.168.1.20:7000'), place('https://home.example')]).toEqual(['192.168.1.20', '192.168.1.20:7000', 'home.example']);
  expect([secondsSay(1), secondsSay(10)]).toEqual(['Tries again in 1 second', 'Tries again in 10 seconds']);
});
test('the small note', () => {
  expect((['off', 'net', 'start', 'down', 'cert'] as const).map((cause) => noteOf({ ...x, cause }))).toEqual(["Maple Street doesn't answer", 'No network', 'Maple Street is starting', "Maple Street doesn't answer", "Maple Street doesn't answer"]);
});

test('nobody hears whose home it is before they are signed in', () => {
  expect([typed("Nora's home"), typed('Nora’s home'), typed('Maple Street'), typed(undefined)].map(homeOf)).toEqual(['movo', 'movo', 'Maple Street', 'movo']);
});
