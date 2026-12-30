// A film arrives with its subtitles: movo gets them first, and only then tells who asked
export default async (t) => {
  await t.see('Blade Runner 2049'); await t.see('subtitles'); await t.look('request');
  await t.go('title', { id: 'blade-runner-2049' }); await t.see('Ready to watch'); await t.see('Hungarian and English subtitles'); await t.look('film');
  await t.as('aron', 'title', { id: 'blade-runner-2049' }); await t.see('Hungarian and English subtitles'); await t.look('Áron');
};
