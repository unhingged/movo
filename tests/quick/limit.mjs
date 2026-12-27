// What somebody in the household may ask for: without a yes, and then how often
export const at = { case: 'no-mine', as: 'nora', path: async (api) => { const all = await api('GET', '/people'); return `/people/${(all.people ?? all).find((p) => p.name === 'Lili').id}`; } };
export default async (t) => {
  const id = t.page.url().split('/').at(-1), now = async () => { const p = await t.api('GET', `/people/${id}`), x = p.person ?? p; return [x.skipsApproval, x.limit?.per]; }, [skips, per] = await now(), other = per === 'month' ? 'week' : 'month';
  t.slow();
  await t.hit(t.page.getByRole('switch', { name: /without asking/ })); await t.wait(200); await t.hit(t.page.getByRole('button', { name: /^Limit/ }).first());
  await t.page.getByRole('dialog').getByText(`Per ${other}`).click(); await t.hit(t.page.getByRole('dialog').getByRole('button', { name: 'Save' })); await t.rest();
  t.is(await now(), [!skips, other], 'without asking, and the limit');
};
