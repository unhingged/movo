// Lili chooses what reaches her phone and her mailbox, and takes the address away
export default async (t) => {
  if (t.real) { await t.press('Lili'); await t.press('What reaches me'); }
  await t.see('movo uses it only to write to you, and Resend delivers it. Leave it empty if you don\'t want email.');
  const on = async (what, by) => t.top().getByRole('checkbox', { name: `${what}, by ${by}` }).getAttribute('aria-checked'), mine = async (topic) => { const c = (await t.api('GET', '/notify/mine')).choices.find((x) => x.topic === topic); return [c.phone, c.email]; };
  const all = async () => { const list = []; for (const what of ['My request is approved or declined', 'What I asked for is ready', 'I sign in on a new device']) for (const by of ['phone', 'email']) list.push(await on(what, by)); return list.join(' '); };
  await t.see('Always by email, to be safe');
  await t.look('mine');
  t.is(await all(), 'true false true false false true', 'what she starts with');
  // Both, one and neither
  await t.press('What I asked for is ready, by email');
  await t.press('My request is approved or declined, by phone');
  await t.press('I sign in on a new device, by phone'); await t.press('I sign in on a new device, by email');
  await t.page.waitForTimeout(300);
  t.is(await all(), 'false false true true true false', 'what she chose');
  if (t.real) { t.is(await mine('ready'), [true, true], 'ready'); t.is(await mine('approved'), [false, false], 'approved'); t.is(await mine('signIn'), [true, false], 'a new device'); }
  await t.type('My email', 'lili@@home');
  await t.see("This isn't an email address yet.");
  await t.type('My email', 'nora@example.com');
  if (t.real) t.refused(422);
  await t.press('Save');
  await t.see('Somebody here already uses this address');
  await t.type('My email', '');
  await t.press('Save');
  await t.see('No more email to you');
  await t.see('Email is empty until you add your address.');
  await t.look('no address');
  t.is(await all(), 'false false true false true false', 'without an address');
  if (t.real) t.is((await t.api('GET', '/notify/mine')).email, null, 'the address');
  await t.type('My email', 'lili@example.org');
  await t.press('Save');
  await t.see('movo writes to lili@example.org from now on');
  t.is(await all(), 'false false true true true false', 'with a new address');
  await t.press('Done');
  await t.gone('Tell me when');
};
