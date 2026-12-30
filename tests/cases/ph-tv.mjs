// A TV shows a code. The phone lets it in with the code or with the camera
export const phone = true;
export default async (t) => {
  await t.see('Open movo on the TV and choose Sign in with your phone.'); await t.see('Type the code that the TV shows, or scan its picture.');
  await t.type('Code on the TV', 'abc234'); await t.see('This code isn\'t right');
  await t.type('Code on the TV', '4k7m2p'); await t.see('Let the TV "Living room" in?'); await t.see('This Apple TV wants to use movo as Áron.');
  await t.press('No'); await t.press('Scan the picture'); await t.see('Point the camera at the picture on the TV.');
  await t.see('Let the TV "Living room" in?');
  await t.press('Let it in'); await t.see('The TV "Living room" is signed in');
  await t.press('Done'); await t.gone('The TV "Living room" is signed in'); await t.see('Living room, Apple TV');
  await t.press('Let a TV in'); await t.see('Code on the TV');
};
