/* The rules of cache.ts and of phone/find/small.ts, held in the code itself: what is stored on a phone can't be seen in a test without one. */
import { expect, test } from 'bun:test';
import { Glob } from 'bun';

const src = `${import.meta.dir}/..`, files = [...new Glob('**/*.{ts,tsx}').scanSync(src)].filter((f) => !f.includes('.test.')), code = await Promise.all(files.map(async (f) => [f, await Bun.file(`${src}/${f}`).text()] as const));

test('what is kept has a limit, and it is set before any page is drawn', () => {
  const by = new Map(code);
  expect(by.get('kit/cache.ts')).toMatch(/configureCache\(\{ maxDiskSize: KEPT \}\)/);
  expect(by.get('kit/cache.ts')).toContain('KEPT = 250_000_000;');
  expect(by.get('kit/index.ts')).toStartWith("import './cache';");
});
test('a large picture is never read with a size, because the copy would be stored too', () => {
  const wrong = code.filter(([, s]) => [...s.matchAll(/loadAsync\((.*)/g)].some(([, call]) => /size=large|backdrop/.test(call!) && /large`\)\s*,|backdrop`\)\s*,|maxWidth/.test(call!))).map(([f]) => f);
  expect(wrong).toEqual([]);
});
test('a cover is only read small from its file, or every page would show the small one', () => {
  const wrong = code.filter(([, s]) => [...s.matchAll(/loadAsync\((.*)/g)].some(([, call]) => /poster`/.test(call!) && /maxWidth/.test(call!) && !call!.startsWith('await onDevice('))).map(([f]) => f);
  expect(wrong).toEqual([]);
});
