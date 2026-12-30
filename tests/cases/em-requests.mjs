import { arrives, asks, kept, moving, nothing } from './_empty.mjs';

// Nobody asked for anything yet. Then somebody does, on another device, and the request takes the place of the empty page
export default async (t) => {
  await nothing(t, 'room', 'No requests yet');
  await t.look('empty');
  t.is(await moving(t), 'running', 'the room');
  await kept(t);
  await nothing(t, 'room', 'No requests yet');
  await arrives(t, () => asks(t, 'aron'), 'Dune', 'No requests yet');
  await t.see('Waiting for you');
  await t.look('first');
};
