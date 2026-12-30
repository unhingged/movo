// The picture is on top and everything one can choose under it. A press hides the buttons, two at a side go ten seconds, pulling down leaves, and the place is kept
import { place, plays, pull, shown, tap, wake } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('Interstellar'); await t.see('Ends at'); await t.see('Subtitles, sound'); await plays(t);
  await wake(t); await tap(t); t.is(await shown(t), 'off', 'the buttons after a press'); await tap(t); t.is(await shown(t), 'on', 'the buttons after another one');
  await t.page.waitForTimeout(400); const a = await place(t); await tap(t, .9); await tap(t, .9); const b = await place(t); if (b < a + 10 || b > a + 14) throw new Error(`two presses on the right went from ${a} to ${b}`);
  await t.press('Chapters'); t.step = 'the fourth chapter'; await t.page.locator(`${t.scope} .wp-ep`).nth(3).click(); const c = await place(t); if (c < 4500 || c > 4520) throw new Error(`the fourth chapter begins at ${c}`); await t.press('Subtitles, sound');
  await t.press('Hungarian'); await t.press('Large'); await t.press('None'); await t.gone('Their size'); await t.press('English'); await t.see('Their size');
  await t.see('As they are'); await t.press('Later'); await t.see('0.5 s later'); await t.press('Earlier'); await t.see('As they are');
  await t.see('As it is. This phone can play the file, so the server only sends it.');
  await t.press('Small 720p'); await t.see('Converted. You chose a smaller picture, so the server makes it while you watch.');
  await wake(t); await t.press('Small window'); await t.see('Carry on watching'); await t.press('Make Interstellar large again'); await t.see('Subtitles, sound');
  await pull(t, 60); await t.see('Ends at');
  await pull(t, 180); await t.see('Carry on watching'); await t.gone('Subtitles, sound');
};
