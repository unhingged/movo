// Lying across the picture is alone. The episodes or the choices come beside it, and another episode starts from there
import { plays, shape, wake } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  t.is(await shape(t), 'wide', 'how it lies'); await plays(t);
  await wake(t); await t.press('Episodes'); t.is(await shape(t), 'side', 'with the episodes'); await t.see('One Way Out');
  await t.press('Subtitles, sound'); await t.see('Dolby TrueHD 5.1');
  await t.press('Only the picture'); t.is(await shape(t), 'wide', 'without them');
  await wake(t); await t.press('Episodes'); await t.press('One Way Out');
  await t.see('Season 1, episode 10. One Way Out'); t.is(await shape(t), 'side', 'after another episode');
  await t.press('Only the picture'); await wake(t); await t.press('Turn the phone upright'); t.is(await shape(t), 'tall', 'upright again');
  await wake(t); await t.press('Lay the phone across'); await wake(t); await t.press('Back'); await t.see('Carry on watching'); await t.see('Episode 9, 25 min left');
};
