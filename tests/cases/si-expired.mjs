import { finds, indexer } from './_indexers.mjs';

// A cookie has run out: paste a new one
export default async (t) => {
  await t.see('The cookie for Velour Matinee has run out');
  await t.see('It lasted 31 days. Sign in there once more and copy a new one.');
  await t.look('list');
  await t.press('Paste a new cookie');
  await t.see('Sign in at Velour Matinee in this browser');
  await t.look('sheet');
  await t.type('Cookie', 'session=wrong');
  await t.press('Test and save');
  await t.see("Velour Matinee doesn't know this cookie.");
  await t.look('refused');
  await t.type('Cookie', 'session=abc');
  await t.press('Test and save');
  await t.see('Velour Matinee works');
  await t.look('works');
  await t.press('Done');
  await t.gone('has run out');
  await t.look('mended');
  if (t.real) {
    t.is((await indexer(t, 'Velour Matinee', 'session=abc')).trouble, null, 'the trouble');
    await finds(t, 'Velour Matinee');
  }
};
