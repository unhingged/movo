// Notifications for phones: a switch, a few things to do on the phone, and a test
export default async (t) => {
  if (t.real) await t.press('Phone notifications');
  await t.see('It costs nothing, and there is no account to make.');
  await t.look('off');
  await t.press('Switch on');
  await t.see('On for everybody here');
  await t.look('on');
  // On the phone. The prototype has movo's own app next to it, until that exists it is the app of ntfy
  if (t.real) { await t.press("It's installed"); await t.press("I'm subscribed"); } else await t.proto(() => { Movo.stage.world.W.people[0].allow = true; Movo.stage.draw(); });
  await t.see('A short message to your own phone.');
  await t.look('test');
  await t.press('Send a test');
  await t.see('Sent. Did it arrive?');
  await t.see('Look at the lock screen of your phone.');
  await t.look('sent');
  await t.press("It didn't arrive");
  await t.see('Look for a Focus or Do Not Disturb on the phone.');
  await t.press('Send it again');
  await t.gone('Look for a Focus or Do Not Disturb');
  // What they may say
  await t.see('Past Lives'); await t.see('Ready to watch');
  await t.press('Only that something happened');
  await t.see('Something you asked for is ready'); await t.see('Open movo to see what it is');
  if (t.real) t.is((await t.api('GET', '/notify')).showTitles, false, 'titles in notifications');
  await t.press('Show titles');
  await t.see('Ready to watch');
  await t.press('Yes, it arrived');
  await t.see('Phone notifications work');
  await t.see('For everybody who allows them on their phone');
  await t.look('works');
  if (t.real) {
    const now = await t.api('GET', '/notify'), got = await (await t.page.request.get(`${t.at}/stage/pushes`)).json();
    t.is([now.phones.on, now.showTitles], [true, true], 'phones');
    t.is(got.filter((m) => m.title === 'It works').length, 2, 'tests at the made-up ntfy');
  }
  await t.press('Phone notifications');
  await t.see('It arrived');
  await t.press('Switch off');
  await t.see('Phones hear nothing from movo now');
  if (t.real) t.is((await t.api('GET', '/notify')).phones.on, false, 'phones after switching off');
  await t.press('Undo');
  await t.see('On for everybody here');
};
