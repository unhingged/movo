// The list for an own ntfy server: one step done, and an earlier one opened again
export const at = { case: 'no-ntfy' };
export default async (t) => {
  await t.hit('Your own ntfy server'); await t.hit("It's running"); await t.page.getByLabel('Address of ntfy').fill('http://192.168.1.20:2586'); await t.hit(t.page.getByRole('button', { name: 'Connect', exact: true }));
  const next = t.page.getByRole('button', { name: "It's installed" }); await next.waitFor();
  t.slow();
  await t.hit(next); await t.wait(300); await t.hit(t.page.getByRole('dialog').getByRole('button', { name: /^Change/ }).first()); await t.rest();
  const done = (await t.api('GET', '/notify')).draft.done; t.is([done.includes('app'), done.includes('run')], [true, false], 'installed, and running');
};
