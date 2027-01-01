// How much is going on, how many films the server converts at once, and never who watches
export default async (t) => {
  await t.see('2 people are watching'); await t.see('The server converts one of the films while they watch. That is hard work.'); await t.gone('Áron');
  await t.look('playing');
  await t.press('One more'); await t.see('3');
  // Each press counts, also when it takes a moment until movo hears of it: the page loads the number again after every step, and one from in between must not come back
  if (t.real) await t.page.route('**/api/play/settings', async (r) => { if (r.request().method() === 'PUT') await t.page.waitForTimeout(400); await r.continue().catch(() => {}); });
  for (let i = 0; i < 3; i++) await t.press('One less');
  if (t.real) await t.comes(() => t.api('GET', '/play/settings'), { atOnce: 0 }, 'after three presses, on the server');
  await t.see('None'); await t.see('A film that a screen can\'t play as it is doesn\'t start there.');
  await t.press('One more'); await t.gone('None');
  if (t.real) await t.comes(() => t.api('GET', '/play/settings'), { atOnce: 1 }, 'on the server');
  await t.go('settings'); await t.see('Watching and downloading'); await t.see('2 people are watching');
  await t.look('settings');
};
