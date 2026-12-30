// What I read: two languages and the sounds, one right after the other
export const at = { case: 'sb-langs', as: 'aron', path: () => '/library' };
export default async (t) => {
  await t.page.getByRole('button', { name: /Áron/ }).first().click(); await t.page.getByRole('button', { name: /What I read/ }).click();
  const lang = (name) => t.page.getByRole('button', { name, exact: true }); await lang('German').waitFor(); const had = await t.api('GET', '/subtitles/mine');
  t.slow();
  await t.hit(lang('German')); await t.wait(300); await t.hit(lang('French')); await t.wait(300); await t.hit(t.page.getByRole('switch', { name: 'Describe sounds for me' })); await t.rest();
  const s = await t.api('GET', '/subtitles/mine'); t.is([[...s.languages].sort(), s.sounds], [[...had.languages, 'de', 'fr'].sort(), !had.sounds], 'what is kept');
};
