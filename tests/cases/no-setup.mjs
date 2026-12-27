// The Messages step of the setup: phones with a switch, email begun and left halfway, and the last page says what is missing
export default async (t) => {
  await t.see('How should movo reach people?');
  await t.see('When something is ready, when movo needs you, or when somebody forgot their password. Choose one or more. Each opens a list to follow.');
  await t.see('Free, through your own Resend account. You need a domain');
  await t.look('step');
  await t.press('Phone notifications');
  await t.press('Switch on');
  await t.see('On for everybody here');
  await t.press('Close');
  await t.see('For everybody who allows them on their phone');
  await t.press('Email');
  await t.press('I have an account');
  await t.type('The domain you added', 'movo.example.com');
  await t.press("It's added");
  await t.see('Wait until Resend says Verified.');
  await t.press('Close');
  await t.see('Next: copy the records, then wait for Verified');
  await t.see('Step 3 of 6');
  await t.look('halfway');
  if (t.real) {
    t.is((await t.api('GET', '/notify')).phones.on, true, 'phones');
    const mail = await t.api('GET', '/email'); t.is([mail.state, mail.draft.domain, mail.draft.done], ['off', 'movo.example.com', ['account', 'domain']], 'email');
  }
  await t.press('Continue');
  await t.see('Who else lives here?');
  await t.press('Skip');
  await t.see('Tells people what happens'); await t.see('On their phones');
  await t.see("Email isn't finished"); await t.see('movo remembers where you were');
  // Straight back to where it stopped
  await t.press("Email isn't finished");
  await t.see('How should movo reach people?');
  await t.press('Email');
  await t.see('Wait until Resend says Verified.');
  await t.look('back at the records');
};
