// When the credits begin, the next episode is ten seconds away
import { plays, wake } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('Next episode in'); await t.see('One Way Out');
  await t.press('Wait'); await t.gone('Next episode in');
  await wake(t); await t.press('Watch now');
  await t.see('Season 1, episode 10. One Way Out'); await plays(t);
  await wake(t); await t.press('Back'); await t.see('Episode 10');
};
