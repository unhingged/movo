import { stranger } from './_people.mjs';

// movo's folder belongs to somebody else. The guide says how to put it right, and goes on once it is
/** The page can't even ask who is there: the frame asks, and the list of steps does. */
export const refused = [422, 422];

export default async (t) => {
  await t.look('welcome');
  t.refused(422); await t.press('Get started');
  await t.see('movo can\'t save anything yet');
  await t.see('Run this on the server, then try again.');
  await t.look('stuck');
  await t.press('Copy the command'); await t.see('Copied');
  if (t.real) {
    t.refused(422); await t.press('Try again'); await t.see('movo can\'t save anything yet');
    t.is((await t.api('GET', '/setup')).code, 'data', 'what the server says');
    t.is((await stranger(t, 'POST', '/setup/owner', { name: 'Nóra', password: 'an invented phrase', email: null, serverName: 'Home', code: null })).refused, 'data', 'an account in a locked folder');
    t.is((await (await t.page.request.get(`${t.at}/stage/state`)).json()).database, false, 'a database in a locked folder');
    await t.page.request.post(`${t.at}/stage/mend/data`);
  }
  await t.press('Try again');
  await t.see('Create your account');
  await t.look('account');
};
