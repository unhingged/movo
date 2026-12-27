// Nóra makes a link for a new member, turns it off and changes her mind, and changes how much Lili may ask for
import { open, nobody, stranger } from './_people.mjs';

export default async (t) => {
  await t.see('In this household');
  await t.look('people');
  await t.press('Invite');
  await t.see('They choose their own name and password. You can change the role later.');
  await t.look('invite');
  await t.press('Member'); await t.press('Create link');
  await t.see('They join as a member.');
  await t.see('It works once and for 7 days.');
  await t.look('share');
  await t.press('Copy link'); await t.see('Link copied');
  const link = t.real && await t.page.evaluate(() => navigator.clipboard.readText());
  await t.type('Or send it by email', 'dora'); await t.press('Send'); await t.see('This isn\'t a full email address.');
  await t.type('Or send it by email', 'dora@example.com'); await t.press('Send');
  await t.see('The invite is on its way to dora@example.com.');
  await t.press('Done');
  await t.see('Links nobody has used yet'); await t.see('Works once, for 7 days.');
  await t.look('link');
  await t.press('Turn off'); await t.see('Link turned off'); await t.gone('Links nobody has used yet');
  const free = { secret: link && new URL(link).hash.slice(1), name: 'Dóra', email: null };
  if (link) t.is((await stranger(t, 'POST', '/invites/free', free)).refused, 'invite', 'a link that is turned off');
  await t.press('Undo'); await t.see('Links nobody has used yet');
  if (link) t.is((await stranger(t, 'POST', '/invites/free', free)).name, true, 'the link after Undo');
  await t.press('Show'); await t.see('Share this link'); await t.press('Done');

  await t.press('Lili');
  await t.see('1 of 2 requests left this week');
  await t.look('lili');
  await t.press('Limit');
  await t.see('Declined requests don\'t count.');
  await t.look('limit');
  for (let i = 0; i < 3; i++) await t.press('One more');
  await t.see('5 requests a week');
  await t.press('Save');
  await t.see('4 of 5 requests left this week');
  await t.press('Approve Lili\'s requests without asking');
  await t.press('Viewer'); await t.gone('Approve without asking');
  await t.look('viewer');
  await t.press('Member'); await t.see('Approve without asking');
  await t.press('Sign Android tablet out'); await t.see('Android tablet signed out'); await t.see('Not signed in anywhere');
  if (!t.real) return;
  const { person: lili, devices } = await t.api('GET', '/people/lili');
  t.is([lili.role, lili.limit, lili.skipsApproval, devices], ['member', { count: 5, per: 'week' }, true, []], 'Lili on the server');
  await nobody(t); await open(t, link); await t.see('Nóra invites you to movo');
};
