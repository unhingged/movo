// Prepares the made-up household for a test, on the computer that runs Maestro. WANT: home | tv | forgot | invite
const at = 'http://' + MOVO, head = { 'X-Movo': '1', 'Content-Type': 'application/json' };
const post = (path, body, token) => { const r = http.post(at + '/api' + path, { headers: token ? Object.assign({ Authorization: 'Bearer ' + token }, head) : head, body: JSON.stringify(body || {}) }); if (!r.ok) throw new Error(path + ' ' + r.status); return r.body ? json(r.body) : null; };
// Loading takes three seconds, sometimes more than the ten that Maestro waits. Going on in the old household would fail much later and say something else
if (typeof KEEP === 'undefined') { let ok = false; for (let i = 0; i < 4 && !ok; i++) { try { ok = http.get(at + '/stage/world/home').ok; } catch (e) { ok = false; } } if (!ok) throw new Error('The household at ' + at + ' does not load'); }
const boss = () => post('/session', { name: 'Nóra', password: 'any', device: { kind: 'browser', name: 'A test' } }).token;
if (WANT === 'tv') output.code = post('/pair', { kind: 'appleTv', name: 'Guest room' }).code;
if (WANT === 'forgot') output.code = post('/people/lili/password', {}, boss()).code;
if (WANT === 'invite') output.link = 'movo://join?link=' + encodeURIComponent(at + '/' + post('/invites', { role: 'member', limit: { count: 5, per: 'week' }, skipsApproval: false, times: 1, endsAt: new Date(Date.now() + 6 * 864e5).toISOString() }, boss()).link.split('/').slice(3).join('/'));
