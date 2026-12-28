import { becomes, finds, indexer, pick } from './_indexers.mjs';

// A site that asks for a PIN next to the password, and has more behind one row: other addresses, what it shows, and notes
export default async (t) => {
  await pick(t, 'Saltmarsh Lantern');
  await t.see('movo keeps them on this server and sends them only to saltmarsh.example.');
  await t.see('The number you sign in with, next to your password.');
  // Where the PIN is, in the words of the list, right where somebody looks for it
  await t.see('The list says');
  await t.see('You find your PIN on your profile page (saltmarsh.example), below your name.');
  await t.gone('Notes about this site');
  await t.look('form');
  await t.type('Name there', 'nora_b');
  await t.type('Password there', 'the-right-one');
  await t.type('PIN there', 'wrong-1');
  await t.press('More for this site');
  await t.see('Written by the people who keep the list, not by movo.');
  await t.see('What it shows first');
  await t.see('(saltmarsh.example)');
  t.is(/<[a-z]|&[a-z]+;/i.test(await t.words()), false, 'markup on the page');
  await t.look('more');
  await t.choose('What it shows first', 'The most shared');
  await t.press('Only free downloads');
  await t.choose('Address', 'saltmarsh.example.com');
  await t.see('sends them only to saltmarsh.example.com.');
  await t.look('another address');
  await t.press('Test and add');
  await t.see('Saltmarsh Lantern refuses this PIN.');
  await t.see('Check it on your profile page there.');
  await t.look('refused');
  await t.type('PIN there', '48213');
  await t.press('Test again');
  await t.see('Saltmarsh Lantern works and is added');
  await t.look('added');
  if (t.real) {
    const x = await indexer(t, 'Saltmarsh Lantern', 'the-right-one', '48213');
    t.is([x.on, x.trouble, x.address, x.fields.sort, x.fields.freeleech], [true, null, 'https://saltmarsh.example.com', 'seeders', 'true'], 'the indexer');
    await finds(t, 'Saltmarsh Lantern');
  }
  await t.press('Done');
  await t.press('Saltmarsh Lantern');
  await t.press('Name and sign-in');
  await t.press('More for this site');
  await t.look('edit');
  await t.choose('What it shows first', 'The largest');
  await t.press('Test and save');
  await t.see('Saltmarsh Lantern works');
  await t.look('saved');
  await t.press('Done');
  if (t.real) await becomes(t, async () => (await indexer(t, 'Saltmarsh Lantern')).fields.sort, 'size', 'what it shows first');
};
