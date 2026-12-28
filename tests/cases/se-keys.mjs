// Everything with the keyboard, and the focus is always somewhere
const FIELD = 'Search movies, series and people';
export default async (t) => {
  const key = async (k) => { await t.page.keyboard.press(k); await t.page.waitForTimeout(t.real ? 250 : 150); };
  const on = () => t.page.evaluate(() => { const e = document.activeElement; return e.getAttribute('aria-label') || (e.querySelector('b') || e).textContent.trim(); });
  await key('/');
  await t.see('Popular now');
  t.is(await on(), FIELD, 'after /');
  await t.page.keyboard.type('s', { delay: 30 });
  await t.see('More titles');
  await t.page.waitForTimeout(700);
  t.is(await on(), FIELD, 'while typing');
  await key('ArrowDown');
  t.is(await on(), 'Severance', 'down from the field');
  await key('ArrowRight');
  t.is(await on() !== 'Severance', true, 'to the people at the right');
  await key('ArrowLeft');
  t.is(await on(), 'Severance', 'back from the people');
  await key('ArrowDown');
  const first = await on();
  await key('ArrowRight');
  const second = await on();
  t.is(first !== second && second !== 'Severance', true, 'to the next poster');
  await key('Enter');
  await t.gone('More titles');
  await t.see(second);
  await t.press('Back');
  await t.see('More titles');
  await t.page.waitForTimeout(300);
  if (t.real) t.is(await on(), second, 'after Back');
  // Whoever types on a result means the field
  if (!t.real) { await t.page.locator(`${t.scope} [aria-label="${FIELD}"]`).focus(); await key('ArrowDown'); }
  await key('h');
  t.is(await on(), FIELD, 'after a letter');
  await key('Escape');
  await t.see('Popular now');
  t.is([await on(), await t.page.inputValue(`${t.scope} [aria-label="${FIELD}"]`)], [FIELD, ''], 'after Escape');
  await key('Escape');
  await t.see('Waiting for you');
  await key('Control+k');
  await t.see('Popular now');
  t.is(await on(), FIELD, 'after Ctrl and K');
};
