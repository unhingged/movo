// A request that waits asks for more. Whoever runs movo has one new message in place of the old one, and it says what is asked for now
export default async (t) => {
  // In the prototype the messages are on the phone, in the app they have a page too
  const messages = async () => (t.real ? (await t.api('GET', '/notes')).notes.filter((n) => n.text.includes('Slow Horses')).map((n) => [n.text, n.read]) : t.proto(() => Movo.stage.world.W.notes.filter((n) => n.to === 'nora' && n.text.includes('Slow Horses')).map((n) => [n.text, n.read])));
  await t.as('nora', 'requests');
  t.is((await messages()).map((m) => m[0]), ['Lili asks for Slow Horses'], 'the message before');
  await t.as('lili', 'request', { id: 'r2' });
  await t.press('Season 3, 6 episodes');
  await t.see('18 episodes');
  await t.press('Season 4, 6 episodes');
  await t.see('24 episodes');
  await t.look('more');
  await t.as('nora', 'request', { id: 'r2' });
  t.is((await messages()).map((m) => m[0]), ['Lili asks for Slow Horses'], 'not after each press');
  await t.time(4);
  t.is(await messages(), [['Lili and Áron ask for seasons 1 to 4 of Slow Horses', false]], 'one new message in its place');
  await t.see('24 episodes');
  await t.look('nora');
  await t.press('Season 1, 6 episodes');
  await t.see('18 episodes');
  await t.press('Season 1, 6 episodes');
  await t.time(4);
  t.is((await messages()).length, 1, 'nobody hears about their own change');
  if (!t.real) return;
  await t.page.goto(`${t.at}/notes`); await t.see('Lili and Áron ask for seasons 1 to 4 of Slow Horses'); await t.gone('Lili asks for Slow Horses');
};
