// What happened to the subtitles: every change with who did it, each one can be taken back, and that as well
export default async (t) => {
  await t.see('Every change to subtitles. Each one can be taken back.'); await t.see('Moved the Hungarian subtitles by 2.4 seconds, by Áron'); await t.see('Put in Hungarian subtitles from a file, by Nóra');
  await t.look('list');
  await t.press('Undo: Knives Out, moved the Hungarian subtitles by 2.4 seconds'); await t.see("It's the way it was before"); await t.see('Taken back');
  await t.look('taken back');
  await t.press('Undo', { inside: "It's the way it was before" }); await t.gone('Taken back');
  await t.look('back again');
  await t.go('settings-subtitles'); await t.press('What happened'); await t.see('Fixed the letters in the Hungarian subtitles');
};
