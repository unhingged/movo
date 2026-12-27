// Two steps of the setup skipped. The first call arrives after the second
export const at = { case: 'setup-resume', late: true };
export default async (t) => {
  const skip = t.page.getByRole('button', { name: 'Skip for now' }), had = (await t.api('GET', '/setup')).skipped; await skip.waitFor();
  t.slow();
  await t.hit(skip); await t.page.getByRole('heading', { level: 1, name: 'What should do the downloading?' }).waitFor(); await t.hit(skip); await t.rest();
  const now = await t.api('GET', '/setup'); t.is([now.at, now.skipped], ['player', [...had, 'indexers', 'clients']], 'where it stopped, and what was skipped');
};
