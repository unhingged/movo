// When the credits begin, the next episode is ten seconds away
import { plays, start, wake } from './_play.mjs';

export default async (t) => {
  await start(t);
  await t.see('Next episode in'); await t.see('One Way Out');
  await t.look('the next one');
  await t.press('Wait'); await t.gone('Next episode in'); await t.see('Next episode');
  await t.press('Watch now');
  await t.see('Season 1, episode 10. One Way Out'); await plays(t);
  await wake(t); await t.press('Back');
  await t.see('Next is episode 10'); await t.see('Watch episode 10');
};
