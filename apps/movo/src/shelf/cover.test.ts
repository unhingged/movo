import { expect, test } from 'bun:test';
import { covered, fileOf, placed, written, type From, type Got } from './cover';
import { list, stood, type Item, type Said } from './pick';

const from: From = { back: '"original-b-1.jpg"', letters: '"original-l-1-en.png"', written: false };

test('a lettering stands where Apple puts it, and fits its place', () => {
  for (const [width, height] of [[1021, 91], [802, 157], [1000, 400], [1100, 795], [300, 900], [10, 10]] as const) {
    const p = placed({ width, height });
    expect([p.x, p.y]).toEqual([90, 72]);
    expect(p.width).toBeLessThanOrEqual(400.001);
    expect(p.height).toBeLessThanOrEqual(162.001);
    expect(p.width / p.height).toBeCloseTo(width / height, 5);
  }
});
test('a long one takes the whole width, a tall one the whole height, and one between them is no larger than both look', () => {
  expect(placed({ width: 1000, height: 100 }).width).toBe(400);
  expect(placed({ width: 1100, height: 795 }).height).toBeCloseTo(162, 5);
  const between = placed({ width: 1000, height: 400 });
  expect(between.width * between.height).toBeCloseTo(56_000, 3);
  // Apple's own is 407 by 163
  expect(between.width).toBeGreaterThan(370);
});
test('a long name is written smaller, and two lines fit', () => {
  const sizes = ['Dune', 'The Grand Budapest Hotel', 'The Assassination of Jesse James by the Coward Robert Ford'].map(written);
  expect(sizes.map((s) => s.size)).toEqual([72, 54, 42]);
  for (const s of sizes) expect(s.line * 2).toBeLessThanOrEqual(s.height);
});
test('a file has another name when anything in it is another', () => {
  const name = fileOf('movie:1', 'Dune', from);
  expect(name).toMatch(/^movie%3A1-[0-9a-z]+\.jpg$/);
  expect(fileOf('movie:1', 'Dune', { ...from })).toBe(name);
  for (const other of [{ ...from, back: '"b2"' }, { ...from, letters: '"l2"' }, { ...from, letters: null, written: true }, { ...from, written: true }]) expect(fileOf('movie:1', 'Dune', other)).not.toBe(name);
});
test('the title only counts when it is written', () => {
  expect(fileOf('1', 'Dune', from)).toBe(fileOf('1', 'Dune: Part One', from));
  expect(fileOf('1', 'Dune', { ...from, written: true })).not.toBe(fileOf('1', 'Dune: Part One', { ...from, written: true }));
});
test('what stands there is read again, but not what an older movo left', () => {
  const one = { id: 'a', title: 'A', picture: 'a-1.jpg', from } as Item, older = { id: 'b', title: 'B', picture: 'b.jpg' } as Item;
  expect([...stood(list([one, older])).keys()]).toEqual(['a']);
  expect(stood(list([one])).get('a')).toEqual(one);
  for (const nothing of [null, '', '{', '{}', 'null']) expect(stood(nothing).size).toBe(0);
});

// ---------- When a picture is made, made again, or stays ----------

const said = { id: 'a', title: 'Dune' } as Said, standing = (f: From): Item => ({ ...said, picture: fileOf('a', 'Dune', f), from: f });
/** A server with these two marks. null: nothing there. undefined: it doesn't answer. Counts what was asked and drawn */
function server(marks: { back?: string | null; letters?: string | null }, { there = true, picture = false } = {}) {
  const did: string[] = [];
  return {
    did,
    there: () => there,
    ask: async (what: 'back' | 'letters', was?: string | null): Promise<Got> => {
      did.push(what);
      const mark = marks[what];
      return mark === undefined ? 'failed' : mark === null ? 'none' : mark === was ? 'same' : { mark, bytes: new Uint8Array(1) };
    },
    draw: async (_: Uint8Array, letters: Uint8Array | null, as: (written: boolean) => Item) => { did.push(letters ? 'draw with letters' : 'draw'); return as(!letters || picture); },
  };
}
test('the first time both are asked for and it is drawn', async () => {
  const s = server({ back: 'b1', letters: 'l1' });
  expect(await covered(said, true, undefined, false, s)).toEqual({ item: standing({ back: 'b1', letters: 'l1', written: false }), late: false });
  expect(s.did).toEqual(['back', 'letters', 'draw with letters']);
});
test('without a lettering the name is written, and nobody asks for one', async () => {
  const s = server({ back: 'b1', letters: null });
  expect((await covered(said, false, undefined, false, s)).item?.from).toEqual({ back: 'b1', letters: null, written: true });
  expect(s.did).toEqual(['back', 'draw']);
});
test('nothing changed: the same name, and nothing is drawn', async () => {
  const was = standing({ back: 'b1', letters: 'l1', written: false }), s = server({ back: 'b1', letters: 'l1' });
  expect(await covered(said, true, was, false, s)).toEqual({ item: was, late: false });
  expect(s.did).toEqual(['back', 'letters']);
  const asked = server({});
  expect(await covered(said, true, was, true, asked)).toEqual({ item: was, late: false });
  expect(asked.did).toEqual([]);
});
test('a lettering that comes too late is drawn the next time', async () => {
  const first = await covered(said, true, undefined, false, server({ back: 'b1' }));
  expect(first).toEqual({ item: standing({ back: 'b1', letters: null, written: true }), late: true });
  // Also when the title was asked for not long ago
  const then = await covered(said, true, first.item!, true, server({ back: 'b1', letters: 'l1' }));
  expect(then).toEqual({ item: standing({ back: 'b1', letters: 'l1', written: false }), late: false });
  expect(then.item!.picture).not.toBe(first.item!.picture);
});
test('another picture or another lettering makes a new one, and a lettering that is gone does too', async () => {
  const was = standing({ back: 'b1', letters: 'l1', written: false });
  for (const [now, from] of [
    [{ back: 'b2', letters: 'l1' }, { back: 'b2', letters: 'l1', written: false }], [{ back: 'b1', letters: 'l2' }, { back: 'b1', letters: 'l2', written: false }], [{ back: 'b1', letters: null }, { back: 'b1', letters: null, written: true }],
  ] as const) expect(await covered(said, true, was, false, server(now))).toEqual({ item: standing(from), late: false });
});
test('what is there stays when the server or the lettering fails', async () => {
  const was = standing({ back: 'b1', letters: 'l1', written: false });
  for (const now of [{}, { letters: 'l1' }, { back: 'b2' }, { back: 'b1' }]) expect(await covered(said, true, was, false, server(now))).toEqual({ item: was, late: true });
  expect((await covered(said, true, undefined, false, server({}))).item).toBeNull();
});
test('a lettering that is a picture isn\'t asked for again and again', async () => {
  const first = await covered(said, true, undefined, false, server({ back: 'b1', letters: 'l1' }, { picture: true }));
  expect(first).toEqual({ item: standing({ back: 'b1', letters: 'l1', written: true }), late: false });
  const s = server({ back: 'b1', letters: 'l1' });
  expect(await covered(said, true, first.item!, false, s)).toEqual({ item: first.item, late: false });
  expect(s.did).not.toContain('draw with letters');
});
test('a file that the system took away is made again', async () => {
  const was = standing({ back: 'b1', letters: 'l1', written: false }), s = server({ back: 'b1', letters: 'l1' }, { there: false });
  expect((await covered(said, true, was, true, s)).item).toEqual(was);
  expect(s.did).toContain('draw with letters');
});
test('a lettering that movo has made white meanwhile, or that keeps its colours, is drawn anew once', async () => {
  const was = standing({ back: 'b1', letters: 'l1', written: false });
  for (const [ink, mark] of [['white', 'l1.white'], ['colours', 'l1']] as const) {
    const s = server({ back: 'b1', letters: mark }), next = standing({ back: 'b1', letters: mark, written: false, ink });
    // Even when it was asked not long ago: the server just said something new
    expect(await covered(said, true, was, true, s, ink)).toEqual({ item: next, late: false });
    expect(next.picture).not.toBe(was.picture);
    const again = server({ back: 'b1', letters: mark });
    expect(await covered(said, true, next, true, again, ink)).toEqual({ item: next, late: false });
    expect(again.did).toEqual([]);
    // What is there is better than nothing
    expect(await covered(said, true, was, true, server({ back: 'b1' }), ink)).toEqual({ item: was, late: true });
  }
});
