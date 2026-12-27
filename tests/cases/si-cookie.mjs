import { finds, indexer, pick } from './_indexers.mjs';

// Follow the steps for a browser and paste a cookie: words, a wrong one, and one that works
export default async (t) => {
  await pick(t, 'Velour Matinee');
  await t.see('Sign in at Velour Matinee in this browser');
  await t.see('At Velour Matinee it is usually about 30 days.');
  await t.look('form');
  await t.press('Firefox');
  await t.see('Choose Tools, Browser Tools, Web Developer Tools');
  await t.press('Safari');
  await t.see('turn on "Show features for web developers"');
  await t.look('safari');
  await t.type('Cookie', 'just some words');
  await t.see("This isn't the cookie yet.");
  await t.look('words');
  await t.type('Cookie', 'session=wrong; member=41');
  await t.see('Holds 2 values: session and member.');
  await t.press('Test and add');
  await t.see("Velour Matinee doesn't know this cookie.");
  await t.look('refused');
  await t.type('Cookie', 'session=abc; member=41');
  await t.press('Test again');
  await t.see('Velour Matinee works and is added');
  await t.see('The site knows you, so movo is signed in');
  await t.look('added');
  await t.press('Done');
  await t.press('Velour Matinee');
  await t.see('It usually lasts about 30 days');
  await t.look('page');
  if (t.real) {
    const x = await indexer(t, 'Velour Matinee', 'session=abc');
    t.is([x.on, x.trouble, x.site.way], [true, null, 'cookie'], 'the indexer');
    await finds(t, 'Velour Matinee');
  }
};
