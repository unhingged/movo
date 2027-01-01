// The name of a title as lettering: the white one movo made, its own colours when movo says so, and for a movo that says nothing black letters in white, as before. The letterings are drawn here.   node tests/names.mjs
import { app, at, stop } from './_open.mjs';

let good = 0, bad = 0;
const is = (what, saw, want) => { if (JSON.stringify(saw) === JSON.stringify(want)) good++; else { bad++; console.log(`FAIL ${what}: ${JSON.stringify(saw)}`); } };

const asked = [], drawn = {}, lettering = (id) => [`/art/${id}/lettering`, (r) => { const u = new URL(r.request().url()), white = u.searchParams.get('white') === '1'; asked.push(`${id}${u.search}`); return r.fulfill({ contentType: 'image/png', body: drawn[white ? 'white' : id === 'm-5' ? 'picture' : id === 'm-6' ? 'golden' : 'black'] }); }];
const { page, errors, close } = await app({ asks: Object.fromEntries(['m-1', 'm-2', 'm-3', 'm-4', 'm-5', 'm-6'].map(lettering)) });
await page.goto(at);
for (const [name, ink, back] of [['black', '#101014'], ['white', '#ffffff'], ['golden', '#d9a520'], ['picture', '#101014', '#305070']]) drawn[name] = Buffer.from(await page.evaluate(([ink, back]) => {
  const c = Object.assign(document.createElement('canvas'), { width: 600, height: 160 }), x = c.getContext('2d');
  if (back) { x.fillStyle = back; x.fillRect(0, 0, 600, 160); }
  x.fillStyle = ink; x.font = '900 110px sans-serif'; x.fillText('NIGHT FERRY', 10, 120, 580);
  return c.toDataURL('image/png').split(',')[1];
}, [ink, back]), 'base64');

/** What the page shows for a title of which movo says this. */
const shows = (id, ink) => page.evaluate(async ([id, ink]) => { const { load, have } = await import('/src/slices/catalogue/pictures.ts'); await load({ id, hasBackdrop: false, hasLettering: true, ...(ink && { ink }) }); const { name, dark } = have.get(id); return [name, dark]; }, [id, ink]);
is('black letters, and movo says nothing', await shows('m-1'), ['/api/art/m-1/lettering', true]);
is('black letters that keep their colours', await shows('m-2', 'colours'), ['/api/art/m-2/lettering', false]);
is('the white one', await shows('m-3', 'white'), ['/api/art/m-3/lettering?white=1', false]);
is('golden letters, and movo says nothing', await shows('m-6'), ['/api/art/m-6/lettering', false]);
is('a picture is no lettering', await shows('m-5', 'colours'), ['', false]);
// Seen once, a name stays as it was until the page is opened anew
is('before the white one is made', await shows('m-4'), ['/api/art/m-4/lettering', true]);
is('and after', await shows('m-4', 'white'), ['/api/art/m-4/lettering', true]);
is('each is asked for once', asked, ['m-1', 'm-2', 'm-3?white=1', 'm-6', 'm-5', 'm-4']);
is('no errors', errors, []);
await close(); await stop();
console.log(`${good} fine, ${bad} failed`); process.exit(bad ? 1 : 0);
