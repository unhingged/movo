// A movo without movo's key can't tell a real release from another one. It says so, and leads to the versions on GitHub
export default async (t) => {
  await t.see('This movo can\'t check for new versions. The list is on GitHub. In Docker');
  await t.gone('Check again'); await t.gone('Up to date');
  t.is(await t.page.getByRole('link', { name: 'See the versions' }).last().getAttribute('href'), 'https://github.com/unhingged/movo/tags', 'where it leads');
  await t.look('server');
  if (t.real) t.is((await t.api('GET', '/server')).update.canCheck, false, 'the server');
};
