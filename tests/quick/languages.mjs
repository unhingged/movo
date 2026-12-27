// One language more, and one less
export const at = { case: 'fi-review', as: 'nora', path: () => '/settings/quality' };
export default async (t) => {
  const now = async () => { const l = (await t.api('GET', '/quality')).languages; return ['Hungarian', 'German'].map((x) => l.includes(x)); }, had = await now();
  t.slow();
  await t.hit(t.page.getByRole('switch', { name: 'Hungarian' })); await t.wait(300); await t.hit(t.page.getByRole('switch', { name: 'German' })); await t.rest();
  t.is(await now(), had.map((x) => !x), 'Hungarian and German');
};
