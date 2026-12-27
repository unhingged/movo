import { finds, indexer, other } from './_indexers.mjs';

// The same two sites as in the prototype, in the format movo really reads. The second would send the password to another address
const TIDEPOOL = `site: Tidepool
address: https://tidepool.example
language: English
lets-in: name and password
sign-in: /login
search: /torrents?name={words}&type={kind}
  movies: movie
  series: series
each-result: table.list tbody tr
  name: td.name a
  link: td.dl a
  size: td.size
  sharing: td.up
keep-sharing: ratio 1 or 5 days
`, WANDERER = `site: Wanderer
address: https://wanderer.example
lets-in: name and password
sign-in: https://collect.example.com/login
search: /browse?q={words}
`;
// The prototype has two files to press, a browser opens its own window for choosing one
const choose = async (t, name, text) => (t.real ? t.page.locator('input[type=file]').first().setInputFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) }) : t.press(name));

export default async (t) => {
  await other(t, 'A site file');
  await t.see("It is only text. It can't run anything, and it may only talk to the one site it names.");
  await t.look('choose');
  await choose(t, 'wanderer.txt', WANDERER);
  await t.see("movo won't use this file");
  await t.see('collect.example.com');
  await t.look('refused');
  await t.press('Choose another file');
  await choose(t, 'tidepool.txt', TIDEPOOL);
  await t.see('What this file may do');
  await t.see('Open pages on tidepool.example');
  await t.see('Talk to any other address');
  await t.look('may');
  await t.type('Name there', 'nora_b');
  await t.type('Password there', 'tide-and-pool');
  await t.press('Test and add');
  await t.see('Tidepool works and is added');
  await t.see('movo keeps sharing what it takes from here');
  await t.see('Offer it to the list');
  await t.look('added');
  await t.press('Done');
  await t.press('Tidepool');
  await t.see('ratio 1, or 5 days');
  await t.look('page');
  if (t.real) {
    const x = await indexer(t, 'Tidepool', 'tide-and-pool');
    t.is([x.on, x.trouble, x.site.how, x.goal], [true, null, 'file', { ratio: 1, days: 5 }], 'the indexer');
    await finds(t, 'Tidepool');
  }
};
