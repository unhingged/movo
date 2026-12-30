import { file } from './_subs.mjs';

// A file of somebody's own: movo reads it first and says what it found, and only then puts it next to the film
export default async (t) => {
  if (t.real) { await t.press('No Hungarian subtitles yet'); await t.press('Put in a file of your own'); }
  await t.see('Drop a subtitle file here'); await t.see('Its name usually ends in .srt, .ass or .vtt. A .zip works too.'); await t.look('empty');
  await file(t, 'cinema-ticket.pdf'); await t.see("This isn't a subtitle file"); await t.see('cinema-ticket.pdf is a document.'); await t.look('document');
  await file(t, 'my-holiday.srt', { minutes: 11, button: 'Choose another file' }); await t.see('This is for something else'); await t.see('Its last line comes after 11 minutes'); await t.look('something else');
  await file(t, 'subtitle-final2.srt', { minutes: 98, button: 'Choose another file' }); await t.see('It fits this film'); await t.see('The letters are right'); await t.see('movo read a few lines, and they look Hungarian.'); await t.see('.hu.srt'); await t.look('good');
  await t.choose('Language', 'German'); await t.see('.de.srt'); await t.choose('Language', 'Hungarian');
  await t.press('Put it in'); await t.see('Hungarian subtitles are next to the film'); await t.see('Hungarian and English subtitles'); await t.look('put in');
  await t.press('Undo'); await t.see('No Hungarian subtitles yet');
};
