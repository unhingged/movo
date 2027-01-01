import { finds, indexer } from './_indexers.mjs';

// Find one site among 600: by two letters, without accents, by its address, with the arrow keys and with Enter
const first = (t) => t.top().evaluate((e) => [...e.querySelectorAll('.si-item b')].slice(0, 3).map((b) => b.textContent));
const at = (t) => t.page.evaluate(() => document.activeElement.querySelector('b')?.textContent ?? document.activeElement.tagName);
const key = (t, k) => t.page.keyboard.press(k);

export default async (t) => {
  if (!t.real) await t.press('Cancel');
  await t.press('Add an indexer');
  await t.see('600 sites');
  await t.comes(() => at(t), 'INPUT', 'where typing goes when the list opens');
  t.is(await first(t), ['Internet Archive', 'nCore', 'Apró Függöny'], 'the first ones without a search');
  await t.see('Built into movo');
  await t.see('In Hungarian');
  await t.look('all');
  t.is(await t.top().evaluate((e) => [...e.querySelectorAll('.si-item')].length), 600, 'rows');
  await t.type('Find a site', 'ke');
  await t.see('Kék Csengő');
  await t.comes(async () => (await first(t))[0], 'Kék Csengő', 'two letters without an accent');
  await t.look('two letters');
  await t.type('Find a site', 'KINOTAR.EX');
  await t.see('1 of 600 sites');
  await t.see('kinotar.example. ');
  await t.look('address');
  await t.type('Find a site', 'dust');
  await t.see('8 of 600 sites');
  await t.see("Its address has no encryption, so movo doesn't send a sign-in there.");
  await t.see('Not yet');
  await t.look('not yet');
  await key(t, 'ArrowDown');
  await t.comes(() => at(t), 'Dusty Gramophone', 'one down');
  await key(t, 'ArrowDown');
  await t.comes(() => at(t), 'Dusty Harmonica', 'two down');
  await key(t, 'ArrowUp');
  await key(t, 'ArrowUp');
  await t.comes(() => at(t), 'INPUT', 'back in the field');
  // Only its name is known. It comes up when somebody types it, and doesn't count
  await t.type('Find a site', 'velvet com');
  await t.see('Velvet Compass');
  await t.see('No public file says how it works. If it has a Newznab or Torznab address, add it by that.');
  await t.see('0 of 600 sites');
  await t.look('only a name');
  // And one that runs a program movo knows. Pressing it leads to the way that works
  await t.type('Find a site', 'copper owl');
  await t.see('By its address');
  await t.press('Copper Owl');
  await t.see('With your account there');
  await t.press('Back');
  await t.press('Back');
  await t.type('Find a site', 'velvet com');
  await t.press('Members only');
  await t.see('No site fits');
  await t.press('Clear the filters');
  await t.see('600 sites');
  await t.type('Find a site', 'dusty har');
  await t.see('1 of 600 sites');
  await key(t, 'Enter');
  await t.see('Open to everyone, so there is nothing to fill in.');
  await t.look('picked');
  await t.press('Test and add');
  await t.see('Dusty Harmonica works and is added');
  await t.press('Done');
  await t.see('Dusty Harmonica');
  await t.look('list');
  if (t.real) {
    const x = await indexer(t, 'Dusty Harmonica');
    t.is([x.on, x.trouble], [true, null], 'the indexer');
    await finds(t, 'Dusty Harmonica');
  }
};
