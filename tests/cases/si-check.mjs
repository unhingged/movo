import { finds, indexer, pick } from './_indexers.mjs';

// A site that turns programs away: just trying, then with somebody's own visit, and with a helper program
export default async (t) => {
  await pick(t, 'Marmalade Index');
  await t.see('Marmalade Index may want to see a real browser');
  await t.see("It may let movo in all the same, so just try. If it doesn't, there are two more ways. The site decides who it lets in.");
  await t.look('try');
  await t.press('Test and add');
  await t.see('Marmalade Index wants to see a real browser');
  await t.see('It turned movo away. Show it your own visit, or let a helper program open it.');
  await t.look('turned away');
  await t.press('Use your own visit');
  await t.look('visit');
  await t.type('Cookie', 'visit=refused');
  await t.press('Test and add');
  await t.see('Marmalade Index turned movo away');
  await t.look('away');
  await t.press('A helper program');
  await t.see('It opens the site in a real browser on your own server and hands the page to movo.');
  await t.look('helper');
  await t.type('Address of the helper', 'http://nowhere.example:8191');
  await t.press('Test and add');
  await t.see('Nothing answers at nowhere.example:8191.');
  await t.look('no helper');
  await t.type('Address of the helper', 'http://192.168.1.20:8191');
  await t.press('Test again');
  await t.see('Marmalade Index works and is added');
  await t.see('The site let it in this time');
  await t.look('added');
  await t.press('Done');
  await t.press('Marmalade Index');
  await t.see('Through your helper program');
  await t.look('page');
  if (t.real) {
    t.is((await indexer(t, 'Marmalade Index')).helper, 'http://192.168.1.20:8191', 'the helper');
    await finds(t, 'Marmalade Index');
  }
  await t.press('Remove');
  await t.see('Remove Marmalade Index?');
  await t.look('remove');
  await t.press('Remove');
  await t.gone('Marmalade Index');
  await t.press('Add an indexer');
  await t.type('Find a site', 'Marmalade');
  await t.press('Marmalade Index');
  await t.press('Your own visit');
  await t.type('Cookie', 'visit=abc');
  await t.press('Test and add');
  await t.see('Marmalade Index works and is added');
  await t.see('Come back with your visit');
  await t.look('with a visit');
  if (t.real) {
    const x = await indexer(t, 'Marmalade Index', 'visit=abc');
    t.is([x.helper, x.byCookie], [null, true], 'the way in');
    await finds(t, 'Marmalade Index');
  }
};
