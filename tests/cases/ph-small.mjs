// The film goes on in a small window on every page, in any corner, until somebody closes it or makes it large again
import { place } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  const box = t.page.locator(`${t.scope} .wp`), corner = () => box.getAttribute('data-corner');
  await t.see('Carry on watching'); const a = await place(t); await t.press('Library'); await t.see('19 titles, newest first'); t.step = 'it goes on'; for (let i = 0; i < 60 && await place(t) <= a; i++) await t.page.waitForTimeout(100); if (await place(t) <= a) throw new Error('it stands still');
  t.step = 'pull it into another corner'; const b = await box.boundingBox(), x = b.x + b.width / 2, y = b.y + b.height / 2; await t.page.mouse.move(x, y); await t.page.mouse.down(); await t.page.mouse.move(x - 90, y - 200, { steps: 5 }); await t.page.mouse.move(x - 190, y - 480, { steps: 5 }); await t.page.mouse.up(); t.is(await corner(), 'tl', 'the corner');
  await t.press('Make Interstellar large again'); await t.see('Subtitles, sound'); if (await place(t) < a) throw new Error('the place is lost');
  await t.press('Small window'); await t.press('Close Interstellar'); await t.see('Interstellar is closed. Your place is kept');
};
