// Three seasons, one after the other. The third is pressed while the answer to the first is in and the second is on its way
export const at = { case: 'rq-series' };
export default async (t) => {
  const id = t.page.url().split('/').at(-1), now = async () => (await t.api('GET', `/requests/${id}`)).wish.seasons, had = await now(), s = (n) => t.page.getByRole('button', { name: new RegExp(`^Season ${n},`) }), more = [3, 4, 5];
  t.slow();
  await t.hit(s(3)); await t.wait(300); await t.hit(s(4)); await t.wait(4500); await t.hit(s(5)); await t.rest();
  t.is(await now(), [...had, ...more], 'three on');
  await t.hit(s(3)); await t.wait(300); await t.hit(s(4)); await t.wait(2500); await t.hit(s(5)); await t.rest();
  t.is(await now(), had, 'three off');
};
