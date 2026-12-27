// How much to give back to a site, and for how long
export const at = { case: 'fi-review', as: 'nora', path: async (api) => `/indexers/${(await api('GET', '/indexers')).find((x) => x.site.protocol === 'torrent' && x.on).id}` };
export default async (t) => {
  const id = t.page.url().split('/').at(-1), now = async () => { const x = (await t.api('GET', '/indexers')).find((y) => y.id === id); return [x.goal.ratio, x.goal.days]; };
  await t.page.getByLabel('How long movo shares afterwards').selectOption('own'); await t.page.getByLabel('How much to give back').waitFor(); await t.page.waitForTimeout(1000);
  const [ratio, days] = await now(), want = [ratio === 3 ? 2 : 3, days === 30 ? 7 : 30];
  t.slow();
  await t.page.getByLabel('How much to give back').selectOption(String(want[0])); await t.wait(300); await t.page.getByLabel('Or for how long').selectOption(String(want[1])); await t.rest();
  t.is(await now(), want, 'ratio and days');
};
