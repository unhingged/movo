// Two categories of an indexer switched off
export const at = { case: 'fi-review', as: 'nora', path: async (api) => `/indexers/${(await api('GET', '/indexers')).find((x) => ['newznab', 'torznab'].includes(x.kind ?? x.site.kind) || x.site.protocol === 'usenet').id}` };
export default async (t) => {
  const id = t.page.url().split('/').at(-1), now = async () => (await t.api('GET', '/indexers')).find((y) => y.id === id).skippedCategories.length;
  await t.page.getByRole('button', { name: /^More/ }).click(); const chips = t.page.getByRole('group', { name: 'Movies', exact: true }).getByRole('button'); await chips.first().waitFor();
  const had = await now(), on = await chips.evaluateAll((all) => all.flatMap((x, n) => (x.getAttribute('aria-pressed') === 'true' ? [n] : []))); t.is(on.length > 2, true, 'enough categories to switch off');
  t.slow();
  await t.hit(chips.nth(on[0])); await t.wait(300); await t.hit(chips.nth(on[1])); await t.rest();
  t.is(await now(), had + 2, 'categories that are off');
};
