// check.mjs <port>: whether a stage is worth testing with. Needs nothing but Node
const port = process.argv[2] ?? '6700', at = `http://localhost:${port}`, cookies = {};
const go = async (path, method = 'GET') => {
  const r = await fetch(at + path, { method, redirect: 'manual', headers: { cookie: Object.entries(cookies).map(([k, v]) => `${k}=${v}`).join('; '), 'X-Movo': '1' } });
  for (const s of r.headers.getSetCookie()) { const [k, v] = s.split(';')[0].split('='); cookies[k] = v; }
  const text = await r.text();
  if (r.status >= 400) throw new Error(`${method} ${path} answers ${r.status}: ${text.slice(0, 300)}`);
  return text.startsWith('{') || text.startsWith('[') ? JSON.parse(text) : text;
};
try {
  await go('/stage/world/home', 'POST'); await go('/stage/as/nora');
  const apps = await go('/api/clients'), player = await go('/api/player'), silent = [...apps, player].filter((a) => a.answers === false || a.trouble).map((a) => `${a.name ?? 'Jellyfin'}: ${a.trouble ?? 'no answer'}`);
  if (apps.length !== 2 || silent.length) throw new Error(`Not every program answers. ${silent.join(', ') || `Only ${apps.length} are connected`}`);
  // Every part of movo has to see the stage's made-up disks: 1840 of 8000 GB, and 412 of 1000
  const places = await go('/api/files/places'), gb = (n) => Math.round(n / 1e9);
  const wrong = [[places.finished, 1840, 8000], [places.movies, 1840, 8000], [places.unfinished, 412, 1000]].filter(([p, free, all]) => gb(p.free) !== free || gb(p.total) !== all);
  if (wrong.length) throw new Error(`Wrong free space: ${wrong.map(([p]) => `${p.path} ${gb(p.free)} of ${gb(p.total)} GB`).join(', ')}`);
  const r = async () => (await go('/api/requests/r1')).request;
  await go('/api/requests/r1/approve', 'POST');
  let now = await r();
  for (let i = 0; i < 60 && now.state !== 'ready'; i++) { await go('/stage/time/1', 'POST'); await new Promise((done) => setTimeout(done, 200)); now = await r(); }
  if (now.state !== 'ready') throw new Error(`Past Lives stays ${now.state}${now.stuck ? `, ${now.stuck.text}` : ''} ${now.percent ?? ''}`);
  console.log(`${port} works: the programs answer, and Past Lives went from asked to ready`);
} catch (e) { console.log(`${port} DOESN'T WORK. ${e.message}`); process.exit(1); }
