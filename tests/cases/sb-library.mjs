// Subtitles missing: a filter that is only there while something is missing. Whoever runs movo sees what anybody waits for, everybody else what they read
const on = async (t) => { if (!(await t.words()).includes('movo looks for these by itself')) await t.press('Subtitles missing'); };

export default async (t) => {
  await on(t); await t.see('Before Sunrise'); await t.see('No Hungarian yet'); await t.see('No German yet'); await t.see('2 episodes without Hungarian'); await t.see('3 titles'); await t.see('movo looks for these by itself. There is nothing for you to do.');
  await t.look('missing');
  await t.press('Series'); await t.see('1 title'); await t.gone('Before Sunrise'); await t.press('Not complete'); await t.see('Every series in this selection is complete.');
  await t.press('Show everything'); await t.see('Knives Out'); await t.see('Subtitles missing');
  await t.look('everything');
  await t.press('Subtitles missing'); await t.see('3 titles');
  await t.press('Movies'); await t.see('2 titles'); await t.press('All'); await t.press('Subtitles missing'); await t.see('19 titles');
  await t.as('aron', 'library'); await on(t); await t.see('2 titles'); await t.gone('Little Women'); await t.see('No Hungarian yet');
  await t.look('Áron');
  await t.as('lili', 'library'); await on(t); await t.see('Little Women'); await t.see('No German yet'); await t.look('Lili');
  await t.as('mate', 'library'); await on(t); await t.see('2 titles'); await t.look('Máté');
};
