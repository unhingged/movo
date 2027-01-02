import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { makesSharp } from './sharp';
import type { Me } from './types';

const older: Me = { person: null, setupDone: true, serverName: 'Home', version: '0.3.0' };

test('an older movo is never asked for a sharp picture of an episode', () => {
  expect(makesSharp(older)).toBe(false);
  expect(makesSharp({ ...older, sharpStills: false })).toBe(false);
});

test('a movo that makes them is asked, and one that has not spoken yet too', () => {
  expect(makesSharp({ ...older, version: '0.4.0', sharpStills: true })).toBe(true);
  expect(makesSharp(undefined)).toBe(true);
});

test('lists that draw a whole season at once, 200 episodes too, ask for the small pictures', () => {
  for (const list of ['phone/find/seasons.tsx', 'phone/player/Episodes.tsx']) {
    const places = readFileSync(join(import.meta.dir, '..', list), 'utf8').match(/<Wide [^>]*episode=[^>]*>/g) ?? [];
    expect(places.length).toBeGreaterThan(0);
    for (const place of places) expect(place).toContain(' little');
  }
});
