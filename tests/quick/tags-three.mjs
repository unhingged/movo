// Three tags of a download that waits for a yes. The third is pressed while the answer to the first is in and the second is on its way
export const at = { case: 'fi-review' };
export default async (t) => {
  await t.page.getByRole('link', { name: 'Check', exact: true }).first().click(); await t.page.waitForTimeout(1500);
  const one = (await t.api('GET', '/checks'))[0], on = (c) => c.tags.filter((x) => x.on).map((x) => x.tag).sort(), all = one.tags.map((x) => x.tag).slice(0, 3), s = (tag) => t.page.locator(`[role=switch][data-k="${tag}"]`);
  t.is(all.length, 3, 'tags to press'); t.slow();
  await t.hit(s(all[0])); await t.wait(300); await t.hit(s(all[1])); await t.wait(2500); await t.hit(s(all[2])); await t.rest();
  const was = on(one), want = [...was.filter((x) => !all.includes(x)), ...all.filter((x) => !was.includes(x))].sort();
  t.is(on((await t.api('GET', '/checks')).find((c) => c.id === one.id)), want, 'the tags');
};
