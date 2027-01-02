import { expect, test } from 'bun:test';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { called, canChoose, fewFor, holders, letterOf, regular, REGULARS, saysOf } from './regulars';

const IDS = ['cat', 'owl', 'ghost', 'dog', 'popcorn', 'moon', 'ticket', 'curtain', 'sofa', 'mug', 'reel', 'lolly'], here = (f: string) => readFileSync(join(import.meta.dir, f), 'utf8');
const taken = (...l: [picture: string, name: string][]) => holders(l.map(([picture, name]) => ({ picture, person: { name } })));

test('the twelve regulars, in the order of the drawing', () => {
  expect(REGULARS.map((r) => r.id)).toEqual(IDS);
  expect(new Set(REGULARS.map((r) => r.name)).size).toBe(12);
});
// They lie outside the app, so somebody who only has the app can still run the tests
const SERVER = join(import.meta.dir, '../../../../server/Movo.People/Pictures.cs'), DRAWN = join(import.meta.dir, '../../../../prototype/demo/faces.js');
test.skipIf(!existsSync(SERVER))('the server gives away exactly the ones that this app can draw', () => {
  const known = /Known = \[([^\]]+)\]/.exec(readFileSync(SERVER, 'utf8'))?.[1] ?? '';
  expect([...known.matchAll(/"([^"]+)"/g)].map((m) => m[1]!)).toEqual(IDS);
});
test.skipIf(!existsSync(DRAWN))('they are called and drawn as in the prototype', () => {
  const page: { MovoFaces?: { list: { id: string; name: string; ground: string }[]; svg: (id: string) => string } } = {};
  new Function('window', 'document', readFileSync(DRAWN, 'utf8'))(page, { body: null, addEventListener() {} });
  expect(page.MovoFaces!.list.map(({ id, name, ground }) => ({ id, name, ground }))).toEqual([...REGULARS]);
  // The names of its parts are counted, so only what is drawn is compared. Something else here: run scripts/faces.sh with the new drawing
  const bare = (svg: string) => svg.replace(/^<svg[^>]*>/, '').replace(/ id="[^"]*"/g, '').replace(/url\(#[^)]*\)/g, '').trim();
  for (const { id } of REGULARS) expect(bare(here(`art/${id}.svg`)) === bare(page.MovoFaces!.svg(id)) ? id : `${id} is drawn differently`).toBe(id);
});
test('every one of them is in the app, in all sizes, and on its own colour', () => {
  const code = here('Picture.tsx');
  for (const { id, ground } of REGULARS) {
    for (const f of [...[128, 256, 512, 880].map((n) => `${id}-${n}`), ...[256, 512].map((n) => `${id}-pale-${n}`)]) { expect(existsSync(join(import.meta.dir, `art/${f}.webp`))).toBe(true); expect(code).toContain(`require('./art/${f}.webp')`); }
    expect(here(`art/${id}.svg`)).toContain(`<rect width="120" height="120" fill="${ground}"/>`);
  }
});
test('nobody, an older movo and a picture of a newer app are the letter', () => {
  for (const id of [null, undefined, '', 'dragon', 'Owl', 'constructor', '__proto__', 'toString']) { expect(regular(id)).toBeUndefined(); expect(called(id, 'nora')).toBe('The letter N'); }
  expect(called('curtain', 'Nora')).toBe('Behind the curtain');
  expect([letterOf('édua'), letterOf('😀 Kim'), letterOf('')]).toEqual(['É', '😀', '']);
});
test('an older movo that says nothing about pictures offers none', () => {
  expect(canChoose({})).toBe(false);
  expect(canChoose({ picture: undefined })).toBe(false);
  expect(canChoose({ picture: null })).toBe(true);
  expect(canChoose({ picture: 'dragon' })).toBe(true);
});
test('a picture that somebody has says who', () => {
  const held = taken(['owl', 'Nora'], ['popcorn', 'Ben']);
  expect([held.get('owl'), held.get('cat')]).toEqual(['Nora', undefined]);
  expect([saysOf(regular('owl')!, held.get('owl')), saysOf(regular('cat')!, held.get('cat'))]).toEqual(['Owl. Nora has this one', 'Cat']);
  expect(holders(undefined).size).toBe(0);
});
test('somebody new sees theirs first, and three more that nobody has', () => {
  expect(fewFor('ticket', taken())).toEqual(['ticket', 'lolly', 'popcorn', 'mug']);
  const held = taken(['lolly', 'Nora'], ['mug', 'Ben']), few = fewFor('owl', held);
  expect([few.length, few[0], new Set(few).size]).toEqual([4, 'owl', 4]);
  expect(few.some((id) => held.has(id))).toBe(false);
});
test('in a full home there are fewer, down to none', () => {
  const all = taken(...IDS.map((id): [string, string] => [id, 'Somebody']));
  expect(fewFor(null, all)).toEqual([]);
  expect(fewFor('dragon', all)).toEqual([]);
  expect(fewFor('cat', taken(...IDS.slice(1, 11).map((id): [string, string] => [id, 'Somebody'])))).toEqual(['cat', 'lolly']);
});
