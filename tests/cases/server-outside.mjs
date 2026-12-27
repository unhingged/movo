// From outside is off until somebody chooses one of two safe ways. movo calls itself there before it says that it works
export default async (t) => {
  const outside = async () => (t.real ? (await t.api('GET', '/server')).outside : null);
  await t.see('Off. movo only answers at home');
  await t.press('From outside');
  await t.see('Two ways are safe. Both encrypt everything on the way.');
  await t.look('tailscale');
  await t.type("The server's name in Tailscale", 'home.example.com');
  await t.see('It ends with .ts.net. You find it in Tailscale, under Machines.');
  await t.press('Your own domain');
  await t.see("Best when people shouldn't have to install anything."); await t.see('reverse_proxy 192.168.1.20:6686'); await t.see("Don't open port 6686 on the router itself.");
  await t.look('domain');
  await t.type('Your address', 'http://movo.example.com');
  await t.see('It has to start with https:// and end with your domain.');
  if (t.real) {
    // The prototype believes every address
    await t.type('Your address', 'https://nobody.example.com'); t.refused(422); await t.press('Check and turn on');
    await t.see("movo couldn't reach itself there."); t.is(await outside(), null, 'the address after a check that failed');
  }
  await t.type('Your address', 'https://movo.example.com');
  await t.press('Check and turn on');
  await t.see('movo answers from outside'); await t.see('https://movo.example.com'); await t.see('Turned on from outside');
  await t.look('on');
  if (t.real) t.is(await outside(), 'https://movo.example.com', 'the address');
  await t.press('From outside');
  await t.see('Off. Only people at home can reach movo'); await t.see('Turned off from outside');
  if (t.real) t.is(await outside(), null, 'the address after turning it off');
  await t.press('Undo');
  await t.see('https://movo.example.com');
  await t.press('From outside'); await t.press('From outside');
  await t.press('Tailscale');
  await t.type("The server's name in Tailscale", 'home.example.ts.net');
  await t.press('Check and turn on');
  await t.see('https://home.example.ts.net');
  if (t.real) t.is(await outside(), 'https://home.example.ts.net', 'the name in Tailscale');
};
