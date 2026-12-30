// Not decided yet: the TV plays, and the phone is its remote
export const phone = true;
export default async (t) => {
  await t.see('Episode 9, Nobody\'s Listening! on the TV'); await t.press('Pause the TV'); await t.see('Episode 9, Nobody\'s Listening! on the TV'); await t.press('Play on the TV');
  await t.press('Subtitles, sound'); await t.press('Hungarian'); await t.press('Done');
  await t.press('Library'); await t.see('Living room, 25 min left'); await t.press('Open the remote. Andor is on the TV');
  await t.press('Carry on on this phone'); await t.see('Season 1, episode 9. Nobody\'s Listening!');
};
