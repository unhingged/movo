// The 20 of today are used up: movo says when it goes on, and nothing turns red
export default async (t) => {
  await t.see("Today's 20 are used up"); await t.see('What somebody asked for comes first.'); await t.see('20 of 20 used today'); await t.gone('midnight');
  await t.see('at 13:03');
  await t.look('page');
  await t.press('OpenSubtitles'); await t.see('None left today'); await t.see('All 20 are used. movo goes on');
  await t.look('site');
  if (t.real) t.is(await t.page.evaluate(() => document.querySelectorAll('.sheet .need, .sheet .fail, main .note.need, main .note.fail').length), 0, 'something in the colour of trouble');
  await t.go('overview'); await t.see('Everything answers'); await t.gone('OpenSubtitles doesn');
};
