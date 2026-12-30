// Not decided yet: a film goes to the TV from its page
export const phone = true;
export default async (t) => {
  await t.press('Play it on the TV'); await t.see('Playing on the TV'); await t.press('Back'); await t.press('Open the remote'); await t.press('Turn Interstellar off on the TV'); await t.see('The TV is off. Your place is kept');
};
