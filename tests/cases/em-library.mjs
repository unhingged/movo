import { arrives, asks, kept, moving, nothing } from './_empty.mjs';

// Nothing is in the library. The covers have no colour there, so nobody takes one for a film that is here. Then the first one comes
export default async (t) => {
  await nothing(t, 'grey', 'Nothing in the library yet');
  await t.see('movo shows what it finds in your folders, and everything it adds later.');
  await t.look('owner');
  t.is(await moving(t), 'running', 'the room');
  await t.as('aron', 'library');
  await nothing(t, 'grey', 'Nothing in the library yet');
  await t.see("What the household asks for shows up here once it's ready.");
  await t.look('member');
  await kept(t);
  await t.as('nora', 'library');
  await nothing(t, 'grey', 'Nothing in the library yet');
  await asks(t, 'nora', 'past-lives');
  await arrives(t, () => t.until('Past Lives', 90), 'Past Lives', 'Nothing in the library yet');
  await t.see('1 title');
};
