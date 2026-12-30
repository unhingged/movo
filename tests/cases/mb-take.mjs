// Not decided yet: three episodes for a journey
export const phone = true;
export default async (t) => {
  await t.see('Andor then plays on this phone without internet'); await t.press('Episode 9 47 min to watch'); await t.press('Take it'); await t.see('Andor is coming to this phone');
  await t.press('Library'); await t.press('On this phone 1 title, also without internet'); await t.see('On its way'); await t.time(30); await t.see('Ready, also without internet');
};
