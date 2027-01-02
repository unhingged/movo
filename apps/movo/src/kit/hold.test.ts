import { expect, test } from 'bun:test';
import { Glob } from 'bun';

// A page closes when a finger rests on it and then pulls down, so a finger also rests on what lies there. On a phone and a tablet no hold opens a menu, each does something at once: it has to wait longer (`atOnce`)
test('a hold that does something at once waits longer than a finger that rests before it pulls', async () => {
  const root = `${import.meta.dir}/..`, press = await Bun.file(`${root}/kit/Press.tsx`).text(), opens = await Bun.file(`${root}/kit/Opens.tsx`).text();
  const waits = Number(press.match(/const HOLD = (\d+);/)?.[1]), rests = Number(opens.match(/rests: ([\d.]+)/)?.[1]);
  expect(press).toContain('delayLongPress={atOnce ? HOLD : undefined}');
  expect(waits).toBeGreaterThanOrEqual(rests * 1000 + 500);
  const quick: string[] = [];
  let holds = 0;
  for await (const file of new Glob('phone/**/*.tsx').scan(root)) for (const [, after] of (await Bun.file(`${root}/${file}`).text()).matchAll(/onLongPress=\{([^\n]{0,60})/g)) { holds++; if (!after!.includes('atOnce')) quick.push(file); }
  expect(holds).toBeGreaterThan(3);
  expect(quick).toEqual([]);
});
