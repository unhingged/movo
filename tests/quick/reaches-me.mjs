// "What reaches me": no longer by phone, but by email, in the same line
export const at = { case: 'no-mine' };
export default async (t) => {
  await t.hit('Lili'); await t.page.getByRole('button', { name: 'What reaches me' }).or(t.page.getByRole('link', { name: 'What reaches me' })).first().click();
  const now = async () => { const c = (await t.api('GET', '/notify/mine')).choices.find((x) => x.topic === 'approved'); return [c.phone, c.email]; }, [phone, email] = await now(), box = (by) => t.page.getByRole('checkbox', { name: `My request is approved or declined, by ${by}` });
  t.slow();
  await t.hit(box('phone')); await t.wait(300); await t.hit(box('email')); await t.rest();
  t.is(await now(), [!phone, !email], 'phone and email');
};
