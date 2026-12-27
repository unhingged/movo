# The outside world for bundle.mjs, in the closed network of the real programs: an indexer for Usenet and one for torrents (7709), and a news server (1119).
# Every release is one real file: /w/film.mkv for a film, /w/episode.mkv for an episode. NZBs and torrents have real sizes and real pieces.
# A release with "GONE" in its name has lost every third article. One with "REFUSED" says impossible sizes, and the real SABnzbd refuses it without a reason: {"status": false, "nzo_ids": []}.
# It also leads this computer to Jellyfin (8096), because a closed network has no ports of its own. Nobody gets out this way.
import hashlib, http.server, os, socket, socketserver, threading, urllib.parse, zlib
PART, PIECE = 700_000, 4 << 20; TABLE = bytes((b + 42) & 255 for b in range(256))
USENET = [('The.Quiet.Harbor.2021.1080p.WEB-DL.DDP5.1.H.264-HARBOR', '9000101'), ('House.of.Stone.2020.1080p.WEBRip.x265.AAC-REFUSED', '9000107'), ('House.of.Stone.2020.1080p.WEBRip.x265.AAC-GONE', '9000107'), ('House.of.Stone.2020.1080p.WEB-DL.DDP5.1.H.264-SPARROW', '9000107'), ('Low.Tide.S01E01.1080p.WEB-DL.DDP5.1.H.264-HARBOR', '9000201')]
TORRENTS = [('The.Long.Table.2022.1080p.WEB-DL.DDP5.1.H.264-HARBOR', '9000109')]
def path(name): return '/w/episode.mkv' if '.S01E' in name else '/w/film.mkv'
def size(name): return os.path.getsize(path(name))
def parts(name): return (size(name) + PART - 1) // PART
def article(n, name):
    SIZE, N = size(name), parts(name)
    with open(path(name), 'rb') as f: f.seek((n - 1) * PART); d = f.read(PART)
    e = d.translate(TABLE)
    for a, b in ((b'=', b'=}'), (b'\0', b'=@'), (b'\n', b'=J'), (b'\r', b'=M')): e = e.replace(a, b)
    if e[:1] == b'.': e = b'.' + e
    return b'=ybegin part=%d total=%d line=128 size=%d name=%s.mkv\r\n=ypart begin=%d end=%d\r\n' % (n, N, SIZE, name.encode(), (n - 1) * PART + 1, (n - 1) * PART + len(d)) + e + b'\r\n=yend size=%d part=%d pcrc32=%08x\r\n.\r\n' % (len(d), n, zlib.crc32(d))
class News(socketserver.StreamRequestHandler):
    def handle(self):
        w = self.wfile.write; w(b'200 hello\r\n')
        for l in self.rfile:
            c = l.decode('latin1').strip(); u = c.upper().split(' ')[0]; i = c.split(' ')[-1]
            if u == 'QUIT': w(b'205 bye\r\n'); return
            n, r = (int(x) for x in i.strip('<>').split('@')[0].split('.')) if i.endswith('@film>') else (0, 0)
            if u in ('BODY', 'ARTICLE', 'STAT', 'HEAD') and (not n or 'GONE' in USENET[r][0] and n % 3 == 0): w(b'430 no such article\r\n')
            elif u == 'BODY': w(b'222 0 ' + i.encode() + b'\r\n' + article(n, USENET[r][0]))
            elif u == 'ARTICLE': w(b'220 0 ' + i.encode() + b'\r\nSubject: film\r\n\r\n' + article(n, USENET[r][0]))
            elif u == 'STAT': w(b'223 0 ' + i.encode() + b'\r\n')
            elif u == 'HEAD': w(b'221 0 ' + i.encode() + b'\r\nSubject: film\r\n.\r\n')
            elif u == 'CAPABILITIES': w(b'101 list\r\nVERSION 2\r\nREADER\r\n.\r\n')
            elif u == 'AUTHINFO': w(b'281 ok\r\n')
            else: w(b'200 ok\r\n')
pieces = b''
with open('/w/film.mkv', 'rb') as f:
    while d := f.read(PIECE): pieces += hashlib.sha1(d).digest()
def ben(x): return b'i%de' % x if isinstance(x, int) else ben(x.encode()) if isinstance(x, str) else b'%d:' % len(x) + x if isinstance(x, bytes) else b'd' + b''.join(ben(k) + ben(x[k]) for k in sorted(x)) + b'e'
def torrent(name): return ben({'announce': 'http://outside:7709/announce', 'url-list': f'http://outside:7709/file/{name}.mkv', 'info': {'length': size(name), 'name': f'{name}.mkv', 'piece length': PIECE, 'pieces': pieces}})
def nzb(r):
    N, SIZE = parts(USENET[r][0]), size(USENET[r][0])
    part = 9_999_999 if 'REFUSED' in USENET[r][0] else PART
    return ('<?xml version="1.0" encoding="UTF-8"?>\n<nzb xmlns="http://www.newzbin.com/DTD/2003/nzb"><file poster="a@b" date="1790000000" subject="&quot;%s.mkv&quot; yEnc (1/%d)"><groups><group>alt.binaries.test</group></groups><segments>%s</segments></file></nzb>' % (USENET[r][0], N, ''.join(f'<segment bytes="{part if part > PART else min(PART, SIZE - (n - 1) * PART)}" number="{n}">{n}.{r}@film</segment>' for n in range(1, N + 1)))).encode()
CAPS = b'<?xml version="1.0"?><caps><server title="Small"/><limits max="50" default="25"/><searching><search available="yes" supportedParams="q"/><tv-search available="yes" supportedParams="q,season,ep"/><movie-search available="yes" supportedParams="q,imdbid"/></searching><categories><category id="2000" name="Movies"><subcat id="2040" name="HD"/></category><category id="5000" name="TV"><subcat id="5040" name="HD"/></category></categories></caps>'
class Web(http.server.BaseHTTPRequestHandler):
    protocol_version = 'HTTP/1.1'
    def log_message(self, *a): pass
    def send(self, b, kind, code=200, more=()):
        self.send_response(code); self.send_header('Content-Type', kind); self.send_header('Content-Length', str(len(b)))
        for k, v in more: self.send_header(k, v)
        self.end_headers(); self.wfile.write(b)
    def do_GET(self):
        u = urllib.parse.urlparse(self.path); q = {k: v[0] for k, v in urllib.parse.parse_qs(u.query).items()}; at = u.path.strip('/').split('/')
        if at[0] == 'announce': return self.send(b'd8:intervali1800e5:peers0:e', 'text/plain')
        if at[0] == 'file':
            SIZE = size(at[1]); a, _, b = self.headers.get('Range', f'bytes=0-{SIZE - 1}')[6:].partition('-'); a = int(a); b = min(int(b or SIZE - 1), SIZE - 1)
            with open(path(at[1]), 'rb') as f: f.seek(a); d = f.read(b - a + 1)
            return self.send(d, 'video/x-matroska', 206 if 'Range' in self.headers else 200, [('Content-Range', f'bytes {a}-{b}/{SIZE}'), ('Accept-Ranges', 'bytes')])
        usenet = at[0] == 'usenet'; all = USENET if usenet else TORRENTS; kind = 'application/x-nzb' if usenet else 'application/x-bittorrent'; ns = 'newznab' if usenet else 'torznab'
        if len(at) > 2 and at[1] == 'get': return self.send(nzb(int(at[2])) if usenet else torrent(all[int(at[2])][0]), kind)
        if q.get('t') == 'caps': return self.send(CAPS, 'application/xml')
        want = q.get('imdbid', '').replace('tt', '').lstrip('0'); words = q.get('q', '').lower().split(); hit = [(i, r) for i, r in enumerate(all) if (r[1] == want if want else all and words and all_in(words, r[0]))]
        item = lambda i, r, SIZE: f'<item><title>{r[0]}</title><guid>{ns}{i}</guid><link>http://outside:7709/{at[0]}/get/{i}</link><pubDate>Sat, 26 Dec 2026 10:00:00 +0000</pubDate><enclosure url="http://outside:7709/{at[0]}/get/{i}" length="{SIZE}" type="{kind}"/><{ns}:attr name="category" value="{5040 if ".S01E" in r[0] else 2040}"/><{ns}:attr name="size" value="{SIZE}"/><{ns}:attr name="imdb" value="{r[1]}"/><{ns}:attr name="seeders" value="40"/><{ns}:attr name="peers" value="44"/></item>'
        self.send(f'<?xml version="1.0"?><rss version="2.0" xmlns:newznab="http://www.newznab.com/DTD/2010/feeds/attributes/" xmlns:torznab="http://torznab.com/schemas/2015/feed"><channel><title>Small</title><newznab:response offset="0" total="{len(hit)}"/>{"".join(item(i, r, size(r[0])) for i, r in hit)}</channel></rss>'.encode(), 'application/xml')
def all_in(words, name): return all(w in name.lower() for w in words)
def pipe(a, b):
    try:
        while d := a.recv(65536): b.sendall(d)
    except OSError: pass
    for s in (a, b):
        try: s.shutdown(socket.SHUT_RDWR)
        except OSError: pass
def lead():
    door = socket.create_server(('0.0.0.0', 8096))
    while True:
        a, _ = door.accept()
        try: b = socket.create_connection(('jellyfin', 8096), 5)
        except OSError: a.close(); continue
        for way in ((a, b), (b, a)): threading.Thread(target=pipe, args=way, daemon=True).start()
threading.Thread(target=lead, daemon=True).start()
class T(socketserver.ThreadingTCPServer): allow_reuse_address = True; daemon_threads = True
threading.Thread(target=T(('0.0.0.0', 1119), News).serve_forever, daemon=True).start(); print('ready', flush=True); http.server.ThreadingHTTPServer(('0.0.0.0', 7709), Web).serve_forever()
