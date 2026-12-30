import { arrives, asks, kept, moving, nothing } from './_empty.mjs';

// Most homes see Downloads empty almost every day: a strip of colours, no cover. Then something is on its way
export default async (t) => {
  await nothing(t, 'film', 'Nothing is downloading');
  await t.look('empty');
  t.is(await moving(t), 'running', 'the strip');
  await kept(t);
  await t.press('Open requests');
  await nothing(t, 'room', 'No requests yet');
  await t.go('activity');
  await nothing(t, 'film', 'Nothing is downloading');
  await arrives(t, () => asks(t, 'nora'), 'Dune', 'Nothing is downloading');
};
