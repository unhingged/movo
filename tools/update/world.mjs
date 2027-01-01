// A made-up movie database that knows any number, for tests that need thousands of films: "Made up film 17" is number 500017. It answers as amply as the real one, and like it with scores, one picture and nothing about real films.
//   const { address, close, asked } = await world(6710)
import { createServer } from 'node:http';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';

export const FIRST = 500_000, nameOf = (n) => `Made up film ${n}`, yearOf = (n) => 1960 + (n % 65);
const WORDS = 'Somebody rings the bell and nobody is there. A letter arrives that was sent before the house was built. Nobody says anything at dinner.';
// One grey picture, 1 x 1
const DOT = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAAAAAA6fptVAAAACklEQVR4nGNoAAAAggCBd81ytgAAAABJRU5ErkJggg==', 'base64');

const card = (id) => { const n = id - FIRST; return { id, title: nameOf(n), original_title: nameOf(n), original_language: 'en', overview: WORDS, release_date: `${yearOf(n)}-05-01`, vote_average: 5 + (n % 40) / 10, vote_count: 200 + n, popularity: n % 900, genre_ids: [18, 35, 878].slice(n % 3), poster_path: `/p-${id}.png`, backdrop_path: `/b-${id}.png`, adult: false, media_type: 'movie' }; };
const whole = (id) => ({
  ...card(id), imdb_id: `tt${9_000_000 + id - FIRST}`, runtime: 90, status: 'Released', tagline: 'Nobody told them.', genres: [{ id: 18, name: 'Drama' }], production_countries: [{ iso_3166_1: 'US', name: 'United States of America' }], production_companies: [{ id: 70, name: 'Two Doors Film' }],
  external_ids: { imdb_id: `tt${9_000_000 + id - FIRST}` }, videos: { results: [{ iso_639_1: 'en', site: 'YouTube', type: 'Trailer', key: `trailer-${id}`, name: 'Trailer', official: true }] }, alternative_titles: { titles: Array.from({ length: 40 }, (_, i) => ({ iso_3166_1: 'DE', title: `${nameOf(id - FIRST)}, name ${i}` })) },
  credits: { cast: Array.from({ length: 90 }, (_, i) => ({ id: 7000 + ((id * 7 + i) % 9000), name: `Somebody ${(id * 7 + i) % 9000}`, character: `Part ${i}`, order: i, profile_path: null })), crew: ['Director', 'Screenplay', 'Editor', 'Producer', 'Original Music Composer'].map((job, i) => ({ id: 6000 + ((id + i) % 900), name: `Maker ${(id + i) % 900}`, job, department: 'Crew' })) },
  translations: { translations: [] }, images: { logos: [], backdrops: Array.from({ length: 6 }, (_, i) => ({ file_path: `/b-${id}-${i}.png`, iso_639_1: null, vote_average: i, vote_count: 3, width: 3840, height: 2160 })), posters: [] }, release_dates: { results: [{ iso_3166_1: 'US', release_dates: [{ certification: 'PG-13', type: 3 }] }] },
});

/** films: how many there are in the lists. Any other number is answered too. */
export async function world(port, films = 2000) {
  const asked = { all: 0 }, page = (q, all) => { const p = +(q.get('page') ?? 1); return { page: p, total_pages: Math.ceil(all.length / 20), total_results: all.length, results: all.slice((p - 1) * 20, p * 20) }; }, some = (n, by = 1) => Array.from({ length: Math.min(n, films) }, (_, i) => card(FIRST + ((i * by) % films)));
  const scores = gzipSync(`tconst\taverageRating\tnumVotes\n${Array.from({ length: 400_000 }, (_, i) => `tt${9_000_000 + i}\t${(5 + (i % 40) / 10).toFixed(1)}\t${100 + i}`).join('\n')}\n`);
  const server = createServer((r, a) => {
    asked.all++; const u = new URL(r.url, 'http://x'), path = u.pathname.replace(/^\/(tmdb|imdb)/, ''), json = (o, code = 200) => { a.writeHead(code, { 'content-type': 'application/json' }); a.end(JSON.stringify(o)); }; let m;
    if (path.endsWith('.tsv.gz')) { a.writeHead(200, { 'content-type': 'application/gzip', 'content-length': scores.length, 'last-modified': 'Fri, 01 Jan 2027 00:00:00 GMT' }); return a.end(scores); }
    if (path.startsWith('/t/p/')) { a.writeHead(200, { 'content-type': 'image/png' }); return a.end(DOT); }
    if (path === '/3/authentication') return json({ success: true, status_code: 1, status_message: 'Success.' });
    if (/^\/3\/(trending\/all\/week|movie\/popular|discover\/movie)$/.test(path)) return json(page(u.searchParams, some(400, 7)));
    if ((m = path.match(/^\/3\/search\/(movie|multi)$/))) { const n = u.searchParams.get('query')?.match(/^Made up film (\d+)$/i)?.[1]; return json(page(u.searchParams, n === undefined ? [] : [card(FIRST + +n)])); }
    if ((m = path.match(/^\/3\/movie\/(\d+)$/))) return json(whole(+m[1]));
    if (/^\/3\/movie\/\d+\/recommendations$/.test(path)) return json(page(u.searchParams, some(20, 11)));
    if (path.startsWith('/3/find/')) return json({ movie_results: [], tv_results: [] });
    if (/^\/3\//.test(path) && !/\/(movie|tv|person|collection)\/\d+/.test(path)) return json({ page: 1, total_pages: 1, total_results: 0, results: [] });
    json({ status_code: 34, status_message: 'The resource you requested could not be found.' }, 404);
  });
  // Docker Desktop leads host.docker.internal to localhost. On Linux it is the address of Docker's own network, and nobody else can get there
  const at = process.platform === 'linux' ? execFileSync('docker', ['network', 'inspect', 'bridge', '-f', '{{(index .IPAM.Config 0).Gateway}}'], { encoding: 'utf8' }).trim() : '127.0.0.1';
  await new Promise((go, no) => server.once('error', no).listen(port, at, go));
  return { address: `http://host.docker.internal:${port}`, asked, close: () => server.close() };
}
