import { arrives, asks, kept, nothing } from './_empty.mjs';

// A member who hasn't asked for anything. The button leads to Discover, and what is asked for elsewhere shows up by itself
export default async (t) => {
  await nothing(t, 'room', 'Nothing asked for yet');
  await t.look('empty');
  await t.press('Find something');
  await t.see('Popular this week');
  await t.go('mine');
  await nothing(t, 'room', 'Nothing asked for yet');
  await kept(t);
  await arrives(t, () => asks(t, 'aron'), 'Dune', 'Nothing asked for yet');
  await t.see('Waiting for approval');
  await t.look('first');
};
