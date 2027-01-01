// Ask the person first. A yes changes the request by itself
export default async (t) => {
  await t.press('Ask Lili something');
  await t.see('Is season 1 enough to start with?');
  await t.look('sheet');
  await t.press('Is season 1 enough to start with?');
  await t.press('Send');
  await t.see('Lili gets the question');
  await t.see('Waiting for Lili');
  await t.look('asked');
  await t.as('lili', 'request', { id: 'r2' });
  await t.see('Is season 1 enough to start with?');
  await t.look('lili');
  await t.press('Yes');
  await t.see('Lili: Season 1 is enough');
  await t.look('answered');
  if (t.real) t.is((await t.api('GET', '/requests/r2')).request.seasons, [1], 'the seasons after a yes');
  await t.as('nora', 'request', { id: 'r2' });
  await t.see('6 episodes');
  await t.gone('12 episodes');
  await t.look('nora');
};
