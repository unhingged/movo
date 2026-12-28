// Every email movo sends: its words, the plain text, and where its button leads. The prototype has a mail program for that, the real letters lie at the made-up Resend
import { letters, open } from './_people.mjs';

const HOME = 'It opens movo at Nóra\'s, so it works only at home, on the same Wi-Fi.', NEWS = 'You can choose what reaches you in movo, under your name.', YOURS = `You asked for it. ${NEWS}`, HELP = `You help run movo. ${NEWS}`, STUCK = `You help run movo, and it can't go on without you. ${NEWS}`;
// subject, to, what it says, the button, where it leads
const ALL = [
  ['Choose a new password for movo', 'lili@example.com', ['Choose a new password', 'Type this code where you asked for it, or use the button.', 'Both work once, for 30 minutes.', HOME, 'Somebody asked for a new password for your account. If it wasn\'t you, do nothing. Your password stays as it is.'], 'Choose a new password', 'For Lili\'s account. All other devices are signed out.'],
  ['Nothing good enough for Aftersun yet', 'nora@example.com', ['Needs you', 'Nothing good enough for Aftersun yet', '7 found, none fits. movo looks again every few hours.', HOME, STUCK], 'See what to do', 'This request is gone'],
  ['Parasite is ready to watch', 'aron@example.com', ['Parasite is ready', 'It\'s in the library, so you can watch it right away.', 'It opens Jellyfin at Nóra\'s, so it works only at home, on the same Wi-Fi.', YOURS], 'Watch in Jellyfin', null],
  ['movo asks about Coco', 'nora@example.com', ['Needs you', 'movo asks about Coco', 'movo thinks it belongs with the kids\' movies, but isn\'t sure.', 'The file waits until you answer. Nothing is lost.', HOME, STUCK], 'Answer', 'Parasite'],
  ['Nóra invites you to movo', 'dora@example.com', ['Nóra invites you to movo', 'Find a movie or a series, ask for it, and hear when it\'s ready to watch.', 'The link works once, for 7 days.', HOME, 'Nóra typed this address to invite you. Nothing else comes here unless you join.'], 'Create your account', 'Your name'],
  ['New sign-in to movo', 'aron@example.com', ['New sign-in', 'Your account was opened on iPad, on Sunday 27 December at 15:45.', 'If that was you, there is nothing to do.', HOME, `movo tells you about new devices. ${NEWS}`], 'This wasn\'t me', 'Forgot the password?'],
  ['Your movo password was changed', 'lili@example.com', ['Your password was changed', 'This happened on Sunday 27 December at 14:58. All your other devices were signed out.', HOME, 'movo always tells you when your password changes.'], 'This wasn\'t me', 'Forgot the password?'],
  ['Lili asks for Slow Horses', 'nora@example.com', ['Lili asks for Slow Horses', 'Seasons 1 and 2. A series from 2022.', HOME, HELP], 'Approve or decline', 'Slow Horses'],
  ['Blade Runner 2049 is approved', 'aron@example.com', ['Blade Runner 2049 is approved', 'movo is looking for a good copy. You hear again when it\'s ready.', HOME, YOURS], 'See how far it is', 'Blade Runner 2049'],
  ['Past Lives was declined', 'aron@example.com', ['Past Lives was declined', 'Nóra wrote: "We have it on disc, on the shelf by the TV"', HOME, YOURS], 'See the request', 'Past Lives'],
];
const WHO = { 'lili@example.com': 'lili', 'nora@example.com': 'nora', 'aron@example.com': 'aron' };

export default async (t) => {
  const inbox = t.real ? await letters(t) : null;
  if (t.real) t.is(inbox.map((m) => m.subject), ALL.map((x) => x[0]), 'the letters');
  for (const [i, [subject, to, says, button, leads]] of ALL.entries()) {
    if (t.real) {
      const mail = inbox[i]; t.is(mail.to, to, `who gets "${subject}"`);
      for (const line of says.filter((s) => s !== 'Needs you')) t.is(mail.text.replace(/\s+/g, ' ').includes(line), true, `the plain text of "${subject}" says "${line}"`);
      await t.page.goto('about:blank'); await t.page.setContent(mail.html.replace(/"cid:[^"]*"/g, '""')); for (const line of says) await t.see(line);
      const link = await t.page.getByRole('link', { name: button }).getAttribute('href'); t.is(mail.text.includes(link), true, 'the link in the plain text');
      if (!leads) { t.is(link.startsWith('http://192.168.1.20:8096/web/'), true, 'the link to Jellyfin'); continue; }
      await t.page.goto(`${t.at}/stage/as/${/password|invites|sign-in/.test(subject) ? 'nobody' : WHO[to]}`); if (leads.endsWith('is gone')) t.refused(404); await open(t, link); await t.see(leads);
      continue;
    }
    await t.press(subject); await t.see(`To ${to}`); for (const line of says) await t.see(line);
    await t.press('Plain text'); for (const line of says.filter((s) => s !== 'Needs you')) await t.see(line);
    await t.press('Designed'); await t.press(button);
    await t.see(leads ?? 'Jellyfin opens here with Parasite');
    await t.proto(() => { const c = Movo.stage.screens.find((s) => s.kind === 'web'); c.v.as = null; c.root('inbox', {}); Movo.stage.draw(); });
  }
  // Somebody who sets movo up looks at them in Settings
  await t.as('nora', 'settings-alerts');
  await t.press('See the emails');
  await t.see('Choose a new password for movo');
  await t.look('the emails');
  await t.choose('Which one', 'Something needs you'); await t.press('Plain text'); await t.see('movo at Nóra\'s');
  await t.press('Close');
};
