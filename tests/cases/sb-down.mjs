// OpenSubtitles doesn't answer: movo keeps trying by itself, and Try now asks right away
export default async (t) => {
  await t.see("OpenSubtitles doesn't answer"); await t.see('movo tries again every half hour, and nothing is lost.'); await t.see('Since 18:20.');
  await t.look('page');
  await t.go('overview'); await t.see("OpenSubtitles doesn't answer"); await t.look('overview'); await t.go('settings-subtitles');
  await t.press('Try now'); await t.see('Still no answer. movo keeps trying', 9000);
  if (t.mended) await t.mended();
  await t.press('Try now'); await t.see('OpenSubtitles answers again', 9000); await t.gone('movo tries again every half hour');
};
