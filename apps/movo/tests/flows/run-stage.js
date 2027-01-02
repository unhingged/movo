// Puts up the made-up household and signs its people in, so that a test starts in the middle and types no password. WORLD: world/home | world/trouble | case/<a use case of the prototype>
const at = 'http://' + MOVO, head = { 'X-Movo': '1', 'Content-Type': 'application/json' };
// A household is free again a few seconds after the app that used it was stopped
let up; for (let i = 0; i < 12; i++) { up = http.get(at + '/stage/' + (typeof WORLD === 'undefined' ? 'world/home' : WORLD)); if (up.ok) break; const until = Date.now() + 1500; while (Date.now() < until); }
if (!up.ok) throw new Error('The household is in use: ' + up.status);
const seat = (name) => {
  const r = http.post(at + '/api/session', { headers: head, body: JSON.stringify({ name: name, password: 'any', device: { kind: 'iphone', name: 'A test' } }) });
  if (!r.ok) throw new Error('No sign-in for ' + name + ', ' + r.status);
  const d = json(r.body);
  return encodeURIComponent(JSON.stringify({ base: at, seats: [{ id: d.person.id, name: d.person.name, token: d.token }], now: d.person.id }));
};
output.nora = seat('Nóra');
output.aron = seat('Áron');
// Where the shortcut under the first row of Downloads is: it has no name, because only fingers need it. SPOT: another place, for a tablet
output.spot = typeof SPOT !== 'undefined' ? SPOT : '85%,31%';
