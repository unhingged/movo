import { expect, test } from 'bun:test';
import { stepOf } from './aside';

const step = (buttons: number, width: number) => stepOf(buttons, width, 960, 40);

test('it stands in the middle where nothing is in its way', () => { expect(step(0, 280)).toBe(0); expect(step(236, 375)).toBe(0); expect(step(-700, 280)).toBe(0); });
test('the buttons of a title end at 393: it begins there', () => { expect((960 - 280) / 2 + step(393, 280)).toBe(393); });
test('the buttons of a tall sheet begin at 539: it ends there', () => { expect((960 - 280) / 2 + step(-539, 280) + 280).toBe(539); });
test('a long one never leaves the page', () => { expect(160 + step(600, 640) + 640).toBe(920); expect(160 + step(-300, 640)).toBe(40); expect(step(500, 900)).toBe(0); });
