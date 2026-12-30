import { apart, open, pressed } from './_subs.mjs';

// The words come too late: movo lays them next to other subtitles of the same film and moves them. Whoever runs movo can take that back
export default async (t) => {
  // Small files are compared in no time. Here it takes as long as with a real film, so that what movo says meanwhile is seen too
  if (t.real) await t.page.route(/\/timing(\?|$)/, async (r) => { if (r.request().method() === 'GET') await new Promise((ok) => setTimeout(ok, 1500)); await r.continue(); });
  await t.as('aron', 'title', { id: 'interstellar' }); await open(t, 'Hungarian and English subtitles', 'Hungarian'); await t.press('Something is wrong with them'); await t.press('Fix it');
  await t.see('Comparing them with other subtitles of this film'); await t.see('Now they fit', 15000); await t.see('lines begin together with the English ones.');
  await t.page.waitForTimeout(700); t.is(Math.abs(await apart(t)) <= 1, true, 'the words begin together'); await t.look('after');
  await t.press('Before'); await t.see('They came 2.4 seconds too late'); await t.page.waitForTimeout(700); t.is((await apart(t)) > 20, true, 'the words come later'); t.is(await pressed(t, 'Earlier'), [true], 'Earlier while it shows what was'); await t.look('before');
  await t.press('After'); await t.press('Later'); await t.press('Later'); await t.see('0.2 seconds too late'); await t.press('Earlier'); await t.press('Earlier'); await t.see('Now they fit');
  await t.see("It's still wrong"); await t.gone('Choose others instead'); await t.press('Save the new timing'); await t.see('They fit now'); await t.look('saved');
  await t.as('nora', 'settings-subtitles-log'); await t.see('Moved the Hungarian subtitles by 2.4 seconds'); await t.see('Áron'); await t.look('history');
  await t.press('Undo: Interstellar, moved the Hungarian subtitles by 2.4 seconds'); await t.see("It's the way it was before"); await t.see('Taken back');
  // Nothing to compare with: only Earlier and Later
  await t.go('title', { id: 'amelie' }); await open(t, 'Hungarian and English subtitles', 'Hungarian'); await t.press('Something is wrong with them'); await t.press('Fix it');
  await t.see('There is nothing to compare with', 15000); t.is(await pressed(t, 'Save the new timing'), [true], 'Save before anything moved'); await t.look('alone');
  await t.press('Earlier'); await t.press('Earlier'); await t.see('2.0 seconds earlier'); await t.press('A tenth'); await t.press('Later'); await t.see('1.9 seconds earlier'); await t.look('moved');
  await t.press('Save the new timing'); await t.see('The new timing is saved'); await t.press('Undo');
};
