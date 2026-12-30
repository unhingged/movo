// The same page with the app on the phone: the line under it hands the link over
import { first } from './_people.mjs';

export const phone = true;
export default async (t) => {
  await first(t);
  await t.press('An invite to movo');
  await t.see('Nóra invites you to movo');
  await t.press('Open in the app');
  await t.see('Open this page in');
  await t.press('Open');
  await t.see('movo is on the Wi\u2011Fi at home');
};
