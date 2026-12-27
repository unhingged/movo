// Resend hasn't verified the domain yet. Close it, wait, and carry on where it stopped
export default async (t) => {
  await t.see('Next: copy the records, then wait for Verified');
  await t.see('Step 3 of 6');
  await t.look('halfway');
  await t.press('Email');
  await t.look('records');
  await t.press('It says Verified');
  await t.type('Your email', 'nora@example.com');
  t.refused(422); await t.press('Send the test');
  await t.see("movo.example.com isn't verified yet");
  await t.see('Look at it in Resend. If a record is marked as missing, compare it with what you pasted. If they are all there, it only needs time. Close this and come back later. The rest is saved.');
  await t.look('not yet');
  await t.press('Close');
  await t.see('Step 3 of 6');
  if (t.real) t.is((await t.api('GET', '/email')).state, 'off', 'email while it waits');
  await t.time(24);
  await t.press('Email');
  await t.press('It says Verified');
  await t.press('Send the test');
  await t.see('Sent. Did it arrive?');
  await t.press('Yes, it arrived');
  await t.see('Email is on');
  await t.see('From movo@movo.example.com');
  await t.look('on');
  if (t.real) {
    t.is((await t.api('GET', '/email')).state, 'works', 'email');
    t.is((await (await t.page.request.get(`${t.at}/stage/letters`)).json()).filter((m) => m.subject === 'movo can send email').length, 1, 'only the second test arrived');
  }
};
