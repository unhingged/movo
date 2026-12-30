// Nobody had made good ones yet: the first message says so, and a second one comes with them
export default async (t) => {
  await t.see('Blade Runner 2049'); await t.see('Hungarian'); await t.look('request');
  await t.go('title', { id: 'blade-runner-2049' }); await t.see('Ready to watch'); await t.see('No Hungarian subtitles yet'); await t.see('movo looks again tomorrow'); await t.look('film');
  // A day later. The prototype skips ahead step by step
  if (t.real) for (const minutes of [1500, 5, 5]) await t.page.request.post(`${t.at}/stage/clock/${minutes}`, { timeout: 120_000 });
  await t.until('Hungarian and English subtitles'); await t.look('a day later');
};
