// Subtitles: two switches in the list of languages, one right after the other
export const at = { case: 'sb-overview', as: 'nora', path: () => '/settings/subtitles' };
export default async (t) => {
  const now = () => t.api('GET', '/subtitles/settings'), had = await now(), flip = (name) => t.page.getByRole('switch', { name });
  await t.page.getByRole('button', { name: /^Languages/ }).click(); await flip('Skip what the film speaks').waitFor();
  t.slow();
  await t.hit(flip('Skip what the film speaks')); await t.wait(300); await t.hit(flip('Describe sounds')); await t.rest();
  const s = await now(); t.is([s.skip, s.sounds], [!had.skip, !had.sounds], 'both switches');
};
