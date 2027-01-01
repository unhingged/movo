// Nothing good yet: the line says what is missing and when movo looks again, and somebody can look right now
import { slowly } from './_subs.mjs';

export default async (t) => {
  await t.see('No Hungarian subtitles yet'); await t.look('page');
  await t.press('No Hungarian subtitles yet'); await t.see('No good Hungarian ones yet'); await t.see('and then every week.'); await t.see('There are English ones, and they fit.'); await t.see("Tell me when they're here");
  await t.look('one');
  await t.press("Tell me when they're here"); await t.press('All subtitles of this film'); await t.see('Another language, or a file of your own'); await t.look('all'); await t.press('Done');
  await t.press('No Hungarian subtitles yet'); const go = await slowly(t); await t.press('Look again now'); await t.see('Asking OpenSubtitles'); go(); await t.see('Still no good Hungarian ones. movo keeps looking', 15000);
  await t.see('No good Hungarian ones yet'); await t.look('looked');
  await t.as('aron', 'title', { id: 'before-sunrise' }); await t.press('No Hungarian subtitles yet'); await t.see('Look again now'); await t.gone('Choose by hand'); await t.gone('Put in a file of your own'); await t.look('Áron');
  await t.as('mate', 'title', { id: 'before-sunrise' }); await t.press('No Hungarian subtitles yet'); await t.see('No good Hungarian ones yet'); await t.gone('Look again now'); await t.gone("Tell me when they're here"); await t.look('Máté');
};
