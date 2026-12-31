// When the credits begin, the next episode is ten seconds away
import { key, plays, start, wake } from './_play.mjs';

export default async (t) => {
  await start(t);
  await t.see('Next episode in'); await t.see('One Way Out');
  await t.look('the next one');
  await t.press('Wait'); await t.gone('Next episode in'); await t.see('Next episode');
  await t.press('Watch now');
  await t.see('S1 E10 · One Way Out'); await plays(t);
  // Every episode is a word away. N goes on to the next one
  await key(t, 'e'); await t.see('Announcement'); await t.look('the episodes');
  await key(t, 'ArrowLeft'); await key(t, 'Enter'); await t.see("S1 E9 · Nobody's Listening!"); await plays(t);
  await key(t, 'n'); await t.see('S1 E10 · One Way Out'); await plays(t);
  await wake(t); await t.press('Close');
  await t.see('Next is episode 10'); await t.see('Watch episode 10');
};
