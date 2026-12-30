// An invite in the browser of a phone. The app isn't there, the page says so, and joining works on it all the same
export const phone = true;
export default async (t) => {
  await t.press('An invite to movo');
  await t.see('Nóra invites you to movo'); await t.see('Do you have the movo app?');
  await t.type('Your name', 'Dóra');
  await t.press('Open in the app');
  await t.see('The browser can\'t open the page because the address is invalid.');
  await t.press('OK');
  await t.see('Nothing happened? Then the app isn\'t on this device. You can join right here.');
  await t.type('Choose a password', 'long enough');
  await t.press('Create account');
  await t.see('You\'re in, Dóra');
};
