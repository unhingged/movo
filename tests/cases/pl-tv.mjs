// A TV shows a code, and whoever is signed in here lets it in
export default async (t) => {
  await t.go('discover'); await t.press('Áron'); await t.press('Let a TV in');
  await t.see('Open movo on the TV and choose Sign in with your phone.');
  await t.look('the code');
  t.refused(422);
  await t.type('Code on the TV', 'abc234'); await t.see('This code isn\'t right');
  const code = t.real ? (await t.api('POST', '/pair', { name: 'Living room', kind: 'appleTv' })).code : '4K7M2P';
  await t.type('Code on the TV', code.toLowerCase());
  await t.see('Let Living room in?'); await t.see('This Apple TV wants to use movo as Áron.');
  await t.look('may it?');
  await t.press('Let it in');
  await t.see('Living room is signed in');
  await t.look('it may');
  await t.press('Done'); await t.see('Popular this week');
};
