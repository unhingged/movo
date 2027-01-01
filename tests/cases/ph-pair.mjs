// The browser's half: Nóra shows an invite as a code to scan. The phone app comes later, so the real run opens the link in a phone's browser
export default async (t) => {
  if (t.real) { await t.press('Invite'); await t.press('Create link'); }
  await t.see('Share this link');
  await t.see('Let them scan the code with their phone\'s camera, or send the link. It works once and for 7 days.');
  await t.look('share');
  if (!t.real) return;
  await t.press('Copy link');
  const at = new URL(await t.page.evaluate(() => navigator.clipboard.readText())), stage = (await t.page.context().cookies()).find((c) => c.name === 'stage');
  const { code } = (await t.api('GET', '/invites')).sort((a, b) => b.madeAt.localeCompare(a.madeAt))[0];
  await t.press('Done'); await t.see(`Member link, ${code}`);
  const phone = await t.page.context().browser().newContext({ viewport: { width: 390, height: 844 }, hasTouch: true });
  try {
    await phone.addCookies([stage]);
    const page = await phone.newPage(); await page.goto(t.at + at.pathname + at.hash);
    await page.getByLabel('Your name').fill('Dóra'); await page.getByLabel('Choose a password', { exact: true }).fill('long enough'); await page.getByRole('button', { name: 'Create account' }).click();
    await page.getByRole('button', { name: 'Create account' }).waitFor({ state: 'detached' });
  } finally { await phone.close(); }
  // Nóra's page knows it without a reload
  await t.see('Dóra'); await t.gone(`Member link, ${code}`);
};
