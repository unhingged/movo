import { indexer, pick } from './_indexers.mjs';

// A password that is refused, a test for people, and then the six digits
export default async (t) => {
  await pick(t, 'nCore');
  await t.see('Check that you can sign in at nCore');
  await t.see('nCore has no site file yet. It is the first one movo gets');
  await t.look('form');
  await t.type('Name there', 'nora_b');
  await t.type('Password there', 'a-wrong-one');
  await t.press('Test and add');
  await t.see('nCore refuses this name and password.');
  await t.see('movo tries 2 more times at most');
  await t.look('refused');
  await t.type('Password there', 'a-person-please');
  await t.press('Test again');
  await t.see('nCore wants to see a person');
  await t.look('person');
  await t.press('Use a cookie');
  await t.see('Instead of your name and password, movo borrows the sign-in from your browser.');
  await t.look('cookie');
  if (t.real) {
    // Everything that was sent counts, so the third try would be the last. A cookie that works proves that the account is fine, and movo counts anew
    await t.api('POST', '/indexers', { site: 'ncore', cookie: 'nick=abc; pass=def', anyWay: false });
    const x = await indexer(t, 'nCore', 'pass=def');
    t.is([x.byCookie, x.trouble], [true, null], 'signed in with a cookie');
    await t.api('DELETE', `/indexers/${x.id}`);
  }
  await t.press('Use name and password');
  await t.type('Name there', 'nora_b');
  await t.type('Password there', 'the-right-one');
  await t.press('Test and add');
  await t.see('nCore asks for a code.');
  if (t.real) await t.see('If you never switched that on, check your name and password, or use the cookie of your browser.');
  await t.look('code');
  await t.type('Code', '000000');
  await t.press('Test again');
  await t.see("This code doesn't work any more.");
  await t.look('late');
  await t.type('Code', '123456');
  await t.press('Test again');
  await t.see('nCore works and is added');
  await t.see('Signed in. movo keeps the session, not the code');
  await t.look('added');
  if (t.real) {
    await t.see('Finds Arrival');
    const x = await indexer(t, 'nCore', 'the-right-one', '123456');
    t.is([x.on, x.trouble, x.signedInAs], [true, null, 'nora_b'], 'the indexer');
  }
  await t.press('Done');
  await t.see('nCore');
  await t.look('list');
};
