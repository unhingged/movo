import { open, pressed } from './_subs.mjs';

// Choosing by hand: each one says in plain words why it fits, or why it doesn't
export default async (t) => {
  if (t.real) { await open(t, 'Hungarian and English subtitles', 'Hungarian'); await t.press('Choose others by hand'); }
  await t.see('Choose Hungarian subtitles'); await t.see('The best one is on top. Under each you see why it fits, or why not.', 15000); await t.see('Made for exactly this copy'); await t.see('Same release'); await t.see('Another release. movo checks the timing once it has them');
  await t.see('Translated by a machine'); await t.see('Sentences can be odd. movo never takes these by itself'); await t.see("so it can't fit"); await t.see('left today.'); await t.see('Subtitles provided by');
  await t.look('offers');
  await t.see('Here now'); t.is(await pressed(t, 'Use the one: made for exactly this copy'), [], 'a button for what is here already');
  await t.press('Use the one: made for another copy'); await t.see('Hungarian subtitles are next to the film'); await t.look('taken');
  await open(t, 'Hungarian and English subtitles', 'Hungarian'); await t.see('Chosen by hand'); await t.press('Done');
  // What movo passed over, and why
  await t.go('title', { id: 'before-sunrise' }); await t.press('No Hungarian subtitles yet'); await t.press('Choose by hand'); await t.see('Nothing fits well. These are the ones movo passed over, and why.', 15000); await t.gone('Best'); await t.look('passed over'); await t.press('Cancel');
  await t.as('aron', 'title', { id: 'whiplash' }); await t.see('Hungarian and English subtitles'); await t.gone('Choose Hungarian subtitles');
};
