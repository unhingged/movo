// A series: only the episodes without say something, and Get both asks for the two that are missing
import { slowly } from './_subs.mjs';

export default async (t) => {
  await t.see('2 without Hungarian'); await t.see('No Hungarian subtitles yet'); await t.look('page');
  await t.press('2 episodes without Hungarian subtitles'); await t.see('2 episodes without'); await t.see('7 of 9 in season 1 are here'); await t.see('Each episode counts as 1 of the'); await t.look('episodes');
  await t.press('Half Loop'); await t.see('Episode 2 of season 1, Half Loop'); await t.see('Do they fit?'); await t.look('episode'); await t.press('Done');
  await t.press('2 episodes without Hungarian subtitles'); await t.press('All subtitles of this series'); await t.see('missing'); await t.look('all'); await t.press('Hungarian');
  const go = await slowly(t); await t.press('Get both'); await t.see('Looking'); go(); await t.see('Every episode has them', 20000); await t.see('Season 1, 9 episodes'); await t.look('got both');
  await t.press('Done'); await t.gone('2 without Hungarian'); await t.gone('No Hungarian subtitles yet'); await t.look('whole');
  await t.as('mate', 'title', { id: 'severance' }); await t.press('Hungarian and English subtitles'); await t.gone('Get both'); await t.look('Máté');
};
