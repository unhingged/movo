// What is here comes first in the search and plays from the list. What isn't here can be asked for there
export const phone = true;
export default async (t) => {
  await t.see('To watch now'); await t.see('Not here yet');
  await t.press('Ask for Paddington 2'); await t.see('Nóra gets a message and decides.'); await t.press('Cancel');
  await t.press('Watch Parasite'); await t.see('Ends at'); await t.press('Back'); await t.see('To watch now');
};
