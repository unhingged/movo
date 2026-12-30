// How much is going on, how many films the server converts at once, and never who watches
export default async (t) => {
  await t.see('2 people are watching'); await t.see('The server converts one of the films while they watch. That is hard work.'); await t.gone('Áron');
  await t.look('playing');
  await t.press('One more'); await t.see('3');
  for (let i = 0; i < 3; i++) { await t.press('One less'); await t.page.waitForTimeout(250); }
  await t.see('None'); await t.see('A film that a screen can\'t play as it is doesn\'t start there.');
  await t.press('One more'); await t.gone('None');
  if (t.real) t.is(await t.api('GET', '/play/settings'), { atOnce: 1 }, 'on the server');
  await t.go('settings'); await t.see('Watching and downloading'); await t.see('2 people are watching');
  await t.look('settings');
};
