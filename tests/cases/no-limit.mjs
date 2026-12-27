// Resend takes no more today. News waits for midnight, and whoever forgot the password gets a link by hand
import { first, letters } from './_people.mjs';

export default async (t) => {
  await first(t);
  await t.see("Today's 100 emails are used up"); await t.see('2 emails wait for tomorrow.');
  await t.look('full');
  if (t.real) t.is((await letters(t)).some((m) => m.subject === 'Parasite is ready to watch'), false, 'a letter went out');
  await t.as(t.real ? 'nobody' : null, 'forgot');
  await t.type('Name or email', 'Lili'); await t.press('Send the email');
  // The same as always: a stranger learns nothing
  await t.see('If Lili has an account here with an email address, a message is on its way.');
  await t.as('nora', 'settings-alerts');
  await t.see('Lili wants a new password'); await t.see("The email with the code couldn't go out. Make a link and give it to them yourself.");
  await t.look('Lili waits');
  await t.press('Make a link for Lili');
  await t.see('Whoever has the link can choose the password');
  await t.press('Make a link');
  await t.see('For Lili. Let them scan it, or send the link. It works once, for 30 minutes.');
  await t.look('the link');
  await t.press('Done');
  await t.gone('Lili wants a new password');
  await t.time(24);
  await t.gone("Today's 100 emails are used up"); await t.gone('wait for tomorrow');
  await t.see('Parasite is ready to watch'); await t.see('New sign-in to movo');
  await t.look('after midnight');
  if (!t.real) return;
  const got = await letters(t); for (const [to, subject] of [['aron@example.com', 'Parasite is ready to watch'], ['lili@example.com', 'New sign-in to movo']]) t.is(got.filter((m) => m.to === to && m.subject === subject).length, 1, `"${subject}" at the made-up Resend`);
  t.is(got.some((m) => m.subject === 'Choose a new password for movo'), false, 'a code that is too old went out');
  t.is((await t.api('GET', '/email')).waiting, 0, 'emails that wait');
};
