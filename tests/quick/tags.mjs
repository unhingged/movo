// Two tags of a download that waits for a yes. The first call arrives after the second, as on bad Wi-Fi
export const at = { case: 'fi-review', late: true };
export default async (t) => {
  await t.page.getByRole('link', { name: 'Check', exact: true }).first().click(); await t.page.waitForTimeout(1500);
  const all = await t.api('GET', '/checks'), one = all[0], on = (c) => c.tags.filter((x) => x.on).map((x) => x.tag).sort(), two = one.tags.filter((x) => !x.on).slice(0, 2).map((x) => x.tag);
  t.slow();
  for (const tag of two) { await t.hit(t.page.locator(`[role=switch][data-k="${tag}"]`)); await t.wait(300); }
  await t.rest();
  t.is(on((await t.api('GET', '/checks')).find((c) => c.id === one.id)), [...on(one), ...two].sort(), 'the tags');
};
