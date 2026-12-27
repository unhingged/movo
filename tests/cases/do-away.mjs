// The web side: somebody away from home got an invite. With From outside the next one has an address that works everywhere. The phone app comes later
import { first } from './_people.mjs';

export default async (t) => {
  await first(t);
  const link = async () => (await t.api('POST', '/invites', { role: 'member', limit: null, skipsApproval: false, times: 1, endsAt: new Date(Date.now() + 5 * 864e5).toISOString() })).link;
  if (t.real) t.is((await link()).startsWith('http://192.168.1.20:6686/join/'), true, 'an invite before');
  await t.press('From outside');
  await t.type("The server's name in Tailscale", 'https://home.example.ts.net');
  await t.press('Check and turn on');
  await t.see('movo answers from outside'); await t.see('https://home.example.ts.net');
  await t.look('on');
  if (t.real) t.is((await link()).startsWith('https://home.example.ts.net/join/'), true, 'an invite after');
};
