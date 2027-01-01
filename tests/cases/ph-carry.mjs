// The top of Home is the same for everybody. What somebody has begun is the first row under it. Holding a picture takes it off the row, and nobody else sees any of it
import { hold } from './_hand.mjs';

export const phone = true;
export default async (t) => {
  await t.see('Popular this week'); await t.gone('You stopped yesterday'); await t.see('Carry on watching'); await t.see('1 h 45 min left'); await t.see('Episode 9, 47 min'); await t.see('Episode 4, 25 min left');
  await t.see('Parasite is here'); await t.see('Not here yet'); await t.see('Ask for something, and Nóra decides.');
  await hold(t, 'Watch Andor');
  await t.see('Andor is off this row'); await t.gone('Episode 9, 47 min');
  await t.press('Undo'); await t.see('Episode 9, 47 min');
  await t.press('About Andor'); await t.see('Next is episode 9'); await t.press('Back');
  await t.press('Watch Parasite'); await t.see('Ends at'); await t.press('Back');
  await t.as('nora', 'discover');
  await t.see('Popular this week'); await t.gone('Carry on watching'); await t.see('Ask for something, and movo looks for it.');
  await t.as('mate', 'discover');
  await t.see('You can look around. Nóra can let you ask for titles.');
};
