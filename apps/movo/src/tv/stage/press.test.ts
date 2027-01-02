import { expect, test } from 'bun:test';
import { unsure } from './press';

test('a menu that has just opened gets its first line at once, whatever the TV chose', () => { expect(unsure(20, 5)).toBe(false); expect(unsure(120, 40)).toBe(false); });
test('later the app waits for a key that may still be down, and gives the focus when nothing moved', () => { expect(unsure(700, 100)).toBe(true); expect(unsure(300, 249)).toBe(true); expect(unsure(700, 580)).toBe(false); expect(unsure(700, 250)).toBe(false); });
