// The new version doesn't start, so movo goes back by itself and says why. The second try works
export default async (t) => {
  await t.see('movo 0.2.0 is ready');
  await t.press('Update to 0.2.0');
  await t.see('Updating to 0.2.0');
  await t.see("0.2.0 didn't start, so movo went back to 0.1.0", 20000);
  await t.see('Nothing was lost, and everyone can use movo as before. It stopped while changing the database, which took longer than it should. You can try once more, or wait for the next version.');
  await t.see('Update to 0.2.0 failed'); await t.see('Back on 0.1.0, nothing lost');
  await t.look('failed');
  await t.press('Copy the details'); await t.see('Copied');
  const copied = await t.page.evaluate(() => navigator.clipboard.readText()); t.is(copied.includes('Update to 0.2.0 failed'), true, 'what was copied says it'); await t.gone('Copied');
  await t.press('Problems');
  await t.see('Update to 0.2.0 failed'); await t.gone('Backup made');
  await t.look('problems');
  if (t.real) t.is((await t.api('GET', '/server')).version, '0.1.0', 'the version');
  await t.press('Everything');
  await t.press('Update to 0.2.0');
  await t.see('movo is now 0.2.0', 20000);
  await t.gone("didn't start, so movo went back");
  await t.look('second try');
  if (t.real) t.is((await t.api('GET', '/server')).version, '0.2.0', 'the version after the second try');
};
