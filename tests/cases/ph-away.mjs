// The web side: Nóra turns on From outside, and then movo answers a phone that isn't at home. The phone app comes later
import { first } from './_people.mjs';

export default async (t) => {
  await first(t);
  await t.look('server');
  await t.press('From outside');
  await t.type("The server's name in Tailscale", 'home.example.ts.net');
  await t.press('Check and turn on');
  await t.see('movo answers from outside'); await t.see('https://home.example.ts.net');
  await t.look('on');
  // What a phone that is away asks first
  if (t.real) t.is([(await t.api('GET', '/server')).outside, typeof (await t.api('GET', '/server/hello')).id], ['https://home.example.ts.net', 'string'], 'the server');
};
