import { expect, test } from 'bun:test';
import { choices, heard, inksIn, type Ink } from './inks';

const server = (says: Record<string, Ink>) => ({ says, all: () => new Map(Object.entries(says)) });

test('a name that was seen stays as it was while somebody looks', () => {
  const s = server({}), inks = choices((id) => s.says[id] ?? null, s.all);
  expect(inks.of('a')).toBeNull();
  s.says.a = 'white';
  expect(inks.of('a')).toBeNull();
  // One that comes now is white from the start
  s.says.b = 'white'; s.says.c = 'colours';
  expect([inks.of('b'), inks.of('c')]).toEqual(['white', 'colours']);
});
test('when nobody looks, the white one takes its place, and whoever draws it hears of it', async () => {
  const s = server({}), inks = choices((id) => s.says[id] ?? null, s.all), did: string[] = [];
  inks.again(async (id, ink) => { did.push(`gets ${id} ${ink}`); return () => did.push(`puts ${id}`); });
  const stop = inks.listen(() => did.push('draws'));
  for (const id of ['a', 'b', 'c']) inks.of(id);
  Object.assign(s.says, { a: 'white', c: 'colours', d: 'white' });
  await inks.renew(() => true);
  expect(did).toEqual(['gets a white', 'puts a', 'draws', 'gets c colours', 'puts c', 'draws']);
  expect([inks.of('a'), inks.of('b'), inks.of('c'), inks.version()]).toEqual(['white', null, 'colours', 2]);
  // What is decided isn't asked again
  stop();
  await inks.renew(() => true);
  expect(did).toHaveLength(6);
});
test('somebody comes back while it is on its way: nothing changes before their eyes', async () => {
  const s = server({}), inks = choices((id) => s.says[id] ?? null, s.all);
  let away = true, put = 0;
  inks.again(async () => { away = false; return () => { put++; }; });
  inks.of('a'); inks.of('b');
  Object.assign(s.says, { a: 'white', b: 'white' });
  await inks.renew(() => away);
  expect([put, inks.of('a'), inks.of('b'), inks.version()]).toEqual([0, null, null, 0]);
});
test('one that does not come stays as it is, and the others go on', async () => {
  const s = server({}), inks = choices((id) => s.says[id] ?? null, s.all);
  let down = true;
  inks.again(async (id) => { if (id === 'a' && down) throw new Error('away'); return () => {}; });
  inks.of('a'); inks.of('b');
  Object.assign(s.says, { a: 'white', b: 'white' });
  await inks.renew(() => true);
  expect([inks.of('a'), inks.of('b')]).toEqual([null, 'white']);
  down = false;
  await inks.renew(() => true);
  expect(inks.of('a')).toBe('white');
});
test('an older movo says nothing, and nothing is asked of it', async () => {
  const s = server({}), inks = choices(() => null, s.all);
  let asked = 0;
  inks.again(async () => { asked++; return () => {}; });
  inks.of('a');
  await inks.renew(() => true);
  expect([asked, inks.of('a')]).toEqual([0, null]);
});
test('what movo says is found in every kind of answer', () => {
  const t = (id: string, ink?: Ink) => ({ id, hasLettering: true, hasPoster: true, ...(ink !== undefined && { ink }) });
  const found = inksIn([{ lead: [t('a', 'white'), t('b')], rows: [{ key: 'new', titles: [t('b', 'colours'), t('c', null)] }] }, t('a', 'colours'), { pages: [{ items: [t('d', 'white')] }] }, undefined, null, 3]);
  expect([...found]).toEqual([['a', 'white'], ['b', 'colours'], ['d', 'white']]);
});
test('who comes from a link has no card, so movo is asked before the name is chosen', async () => {
  const s = server({}), inks = choices((id) => s.says[id] ?? null, s.all);
  await heard(false, async () => { s.says.a = 'white'; });
  expect(inks.of('a')).toBe('white');
  // A card that says something is enough
  let asked = 0;
  await heard(true, async () => { asked++; });
  expect(asked).toBe(0);
});
test('a movo that is gone or silent keeps nobody waiting for the name', async () => {
  await heard(false, () => Promise.reject(new Error('gone')));
  const from = Date.now();
  await heard(false, () => new Promise(() => {}), 30);
  expect(Date.now() - from).toBeLessThan(1000);
});
