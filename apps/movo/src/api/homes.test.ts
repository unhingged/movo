import { expect, test } from 'bun:test';
import { carry, kept, know, knowOthers, meKey, NOBODY, seatOf, sit, stand, tokenOf, visit, type Seat, type Session } from './homes';

const A = 'http://192.168.1.20:6686', B = 'http://192.168.0.10:6686', C = 'http://10.0.0.5:6686';
const lili = { id: 'p1', name: 'Lili', token: 'token-of-a' }, there = { id: 'p1', name: 'Lili', token: 'token-of-b' }; // the same id in both, on purpose
const start = (was: unknown): Session => ({ ...NOBODY, ...carry(was), read: true }), old = { base: A, seats: [lili], now: 'p1' };
const both = () => sit(visit(start(old), B), there, B), saved = (s: Session) => JSON.parse(JSON.stringify(kept(s))) as unknown;

test('what was saved before there were several homes is carried over', () => {
  const s = start(old);
  expect([s.base, s.now, tokenOf(s), s.homes]).toEqual([A, 'p1', 'token-of-a', []]);
  expect(saved(s)).toEqual({ ...old, homes: [] });
});
test('broken data keeps what makes sense, and never throws', () => {
  for (const x of [null, undefined, 3, 'x', [], {}, { base: 5 }, { seats: [lili], now: 'p1' }]) expect(carry(x)).toEqual({ base: null, seats: [], now: null, homes: [] });
  expect(carry({ ...old, seats: 'x' })).toEqual({ base: A, seats: [], now: null, homes: [] });
  expect(carry({ ...old, seats: [null, { id: 'p2' }, lili] })).toMatchObject({ seats: [lili], now: 'p1' });
  expect(carry({ ...old, now: 'p9' })).toMatchObject({ seats: [lili], now: null });
  expect(carry({ ...old, homes: [null, { base: B }, { base: B, seats: [there], now: 'p1', role: 'king' }, { base: B, seats: [there], now: 'p1' }, { ...old }] }).homes).toEqual([{ base: B, seats: [there], now: 'p1' }]);
});
test('two homes, and each token stays with its address', () => {
  const s = both();
  expect([s.base, tokenOf(s)]).toEqual([B, 'token-of-b']);
  expect(s.homes.map((h) => [h.base, h.seats[0]!.token])).toEqual([[A, 'token-of-a']]);
  const back = visit(s, A);
  expect([back.base, tokenOf(back)]).toEqual([A, 'token-of-a']);
  expect(back.homes.map((h) => [h.base, h.seats[0]!.token])).toEqual([[B, 'token-of-b']]);
  expect(start(saved(back))).toEqual(back);
});
test('nobody has a sign-in on the way from one home to the other', () => { expect(tokenOf({ ...both(), moving: true })).toBeNull(); });
test('at another door the first home stays as it was, and it is what is saved', () => {
  const first = start({ ...old, name: "Nóra's home", role: 'member' }), door = visit(first, B);
  expect([door.base, door.now, tokenOf(door), door.from]).toEqual([B, null, null, A]);
  expect(kept(door)).toEqual(kept(first));
  expect(visit(door, A)).toEqual(first);
  const further = visit(door, C);
  expect([further.base, further.from, further.homes.length]).toEqual([C, A, 1]);
  expect(kept(further)).toEqual(kept(first));
});
test('a door without anybody inside is forgotten, as before', () => {
  const s = visit(visit(start({ base: A, seats: [], now: null }), B), C);
  expect([s.base, s.from, s.homes]).toEqual([C, null, []]);
});
test('signing out of one home leaves the other. The same goes for one that forgot the token', () => {
  const out = stand(both(), 'p1');
  expect([out.base, out.now, tokenOf(out), out.seats]).toEqual([B, null, null, []]);
  expect(out.homes.map((h) => h.seats[0]!.token)).toEqual(['token-of-a']);
  const again = start(saved(out));
  expect(again.homes).toHaveLength(1);
  expect(tokenOf(visit(again, A))).toBe('token-of-a');
  expect(visit(again, A).homes).toEqual([]);
});
test("another home's answer to \"Who am I?\" is never this home's", () => {
  const first = start(old), door = visit(first, B), keys = [first, door, both(), stand(first, 'p1')].map((s) => JSON.stringify(meKey(s)));
  expect(new Set(keys).size).toBe(4);
  expect(JSON.stringify(meKey(visit(door, A)))).toBe(keys[0]!); // back again: the first home's own answer
});
test('a sign-in that comes too late never gets a seat in another home', () => {
  const back = visit(visit(start(old), B), A);
  expect(sit(back, there, B)).toBe(back);
  expect(tokenOf(back)).toBe('token-of-a');
  const way = { ...visit(start(old), B), moving: true };
  expect(sit(way, there, B)).toBe(way);
});

// ---------- The picture in a seat ----------

const nora = { id: 'p2', name: 'Nora', token: 'token-of-nora' }, tv = (...seats: Seat[]): Session => ({ ...start({ base: A, seats, now: null }), now: seats[0]?.id ?? null });
test('seats of a version that knew no pictures still open, and nothing is added to them', () => {
  const s = start({ base: A, seats: [lili, nora], now: 'p2', homes: [{ base: B, seats: [there], now: 'p1', name: 'Theirs', role: 'member' }] });
  expect([s.seats, tokenOf(s), s.homes[0]!.seats]).toEqual([[lili, nora], 'token-of-nora', [there]]);
  expect(saved(s)).toMatchObject({ seats: [lili, nora] });
});
test('a picture is kept with its seat, also in the other homes, and a broken one is the letter', () => {
  const owl = { ...lili, picture: 'owl' }, s = start({ base: A, seats: [owl], now: 'p1', homes: [{ base: B, seats: [{ ...there, picture: 'cat' }], now: 'p1' }] });
  expect(start(saved(s))).toEqual(s);
  expect([s.seats[0]!.picture, visit(s, B).seats[0]!.picture]).toEqual(['owl', 'cat']);
  for (const picture of [null, 5, '', {}, []]) expect(start({ base: A, seats: [{ ...lili, picture }], now: 'p1' }).seats).toEqual([lili]);
});
test('whoever signs in brings their picture, and an older movo sends none', () => {
  expect(sit(tv(), seatOf({ id: 'p1', name: 'Lili', picture: 'moon' }, 't'), A).seats).toEqual([{ id: 'p1', name: 'Lili', token: 't', picture: 'moon' }]);
  for (const p of [{ id: 'p1', name: 'Lili' }, { id: 'p1', name: 'Lili', picture: null }]) expect(seatOf(p, 't')).toEqual({ id: 'p1', name: 'Lili', token: 't' });
});
test('what movo says about somebody goes into their seat, and only there', () => {
  const s = tv({ ...lili, picture: 'owl' }, nora), next = know(s, [{ id: 'p1', name: 'Lili', picture: 'mug' }, { id: 'p9', name: 'Kim', picture: 'cat' }]);
  expect(next.seats).toEqual([{ ...lili, picture: 'mug' }, nora]);
  expect(know(s, [{ id: 'p1', name: 'Lilla', picture: null }]).seats[0]).toEqual({ ...lili, name: 'Lilla' });
  expect(know(s, [{ id: 'p1', name: 'Lili' }]).seats[0]).toEqual(lili); // the movo was put back to an older one
});
test('nothing is saved again when nothing is new', () => {
  const s = tv({ ...lili, picture: 'owl' }, nora);
  expect(know(s, [{ id: 'p1', name: 'Lili', picture: 'owl' }, { id: 'p2', name: 'Nora', picture: null }])).toBe(s);
  expect(knowOthers(s, 'p2', [{ picture: 'owl', person: { id: 'p1', name: 'Lili' } }])).toBe(s);
});
test('the others on a TV follow the list of who has which picture', () => {
  const s = tv({ ...lili, picture: 'owl' }, { ...nora, picture: 'cat' }, { id: 'p3', name: 'Ben', token: 'x', picture: 'dog' });
  const next = knowOthers(s, 'p1', [{ picture: 'reel', person: { id: 'p2', name: 'Nóra' } }, { picture: 'dog', person: { id: 'p8', name: 'Kim' } }]);
  expect(next.seats).toEqual([{ ...lili, picture: 'owl' }, { ...nora, name: 'Nóra', picture: 'reel' }, { id: 'p3', name: 'Ben', token: 'x' }]); // Ben gave the dog back, and whoever asked isn't in the list
});
