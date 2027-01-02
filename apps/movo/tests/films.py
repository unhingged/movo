# Films for trying the player, one of each kind of file, under names that the made-up film database (Movo.Fakes) knows. Needs ffmpeg, takes half a minute and 800 MB.
# python3 tests/films.py <folder>, then give movo <folder>/films/movies and <folder>/films/series. tests/flows/play-*.yaml say which film they want.
import os, struct, subprocess, sys
from concurrent.futures import ThreadPoolExecutor
M = os.path.abspath(sys.argv[1]); W, F = M + '/made', M + '/films'; os.makedirs(W, exist_ok=True)
def two(n): return struct.pack('>H', n)
def drawn(path, length):
    """A white block at the lower edge, every 20 seconds for 8, the way discs carry their subtitles."""
    out, w, h, sw, sh = b'', 400, 60, 1280, 720
    rows = b''.join(bytes([0, 0x80 | 0x40 | w >> 8, w & 255, 1, 0, 0]) for _ in range(h))
    def part(at, kind, body):
        nonlocal out
        out += b'PG' + struct.pack('>I', int(at * 90000)) + b'\0\0\0\0' + bytes([kind]) + two(len(body)) + body
    part(0, 0x16, two(sw) + two(sh) + b'\x10' + two(0) + b'\0\0\0\0'); part(0, 0x80, b''); n = 1
    for a in range(4, int(length) - 10, 20):
        part(a, 0x16, two(sw) + two(sh) + b'\x10' + two(n) + b'\x80\0\0\1' + two(0) + b'\0\0' + two(440) + two(600)); part(a, 0x17, b'\1\0' + two(440) + two(600) + two(w) + two(h))
        part(a, 0x14, bytes([0, 0, 1, 235, 128, 128, 255])); part(a, 0x15, two(0) + b'\0\xC0\0' + two(len(rows) + 4) + two(w) + two(h) + rows); part(a, 0x80, b''); n += 1
        part(a + 8, 0x16, two(sw) + two(sh) + b'\x10' + two(n) + b'\0\0\0\0'); part(a + 8, 0x17, b'\1\0' + two(440) + two(600) + two(w) + two(h)); part(a + 8, 0x80, b''); n += 1
    open(path, 'wb').write(out)
stamp = lambda s: '%02d:%02d:%02d,000' % (s // 3600, s // 60 % 60, s % 60)
def words(path, length, say):
    open(path, 'w').write(''.join('%d\n%s --> %s\n%s\n\n' % (i + 1, stamp(s), stamp(s + 4), say % (s // 60, s % 60)) for i, s in enumerate(range(2, int(length) - 4, 6))))
def marks(path, length, parts):
    ends = [a for a, _ in parts[1:]] + [length]
    open(path, 'w').write(';FFMETADATA1\n' + ''.join('[CHAPTER]\nTIMEBASE=1/1000\nSTART=%d\nEND=%d\ntitle=%s\n' % (a * 1000, e * 1000, t) for (a, t), e in zip(parts, ends)))
def ff(*a):
    r = subprocess.run(['nice', '-n', '5', 'ffmpeg', '-hide_banner', '-loglevel', 'error', '-y', *map(str, a)], capture_output=True, text=True, stdin=subprocess.DEVNULL)
    if r.returncode: raise SystemExit('ffmpeg: ' + r.stderr[-900:] + '\n' + str(a[-1]))
pic = lambda s, t: ('-f', 'lavfi', '-i', f'testsrc2=s={s}:r=24:d={t}')
tone = lambda hz, t: ('-f', 'lavfi', '-i', f'sine=f={hz}:r=48000:d={t}')
X = ('-c:v', 'libx264', '-preset', 'ultrafast', '-crf', '30', '-g', '72', '-keyint_min', '72', '-sc_threshold', '0', '-bf', '2', '-pix_fmt', 'yuv420p')
def folder(kind, name): p = f'{F}/{kind}/{name}'; os.makedirs(p, exist_ok=True); return p
def cold():  # H.264 and AAC in MP4: goes as it is
    p = folder('movies', 'Cold Harvest (2012)'); ff(*pic('1280x720', 180), *tone(440, 180), *X, '-c:a', 'aac', '-ac', 2, '-metadata:s:a:0', 'language=eng', '-movflags', '+faststart', p + '/Cold Harvest (2012).mp4')
    words(p + '/Cold Harvest (2012).en.srt', 180, 'English beside the film, %d:%02d'); words(p + '/Cold Harvest (2012).hu.srt', 180, 'Magyarul, a film mellett, %d:%02d')
def salt():  # H.264 and DTS in MKV, three sounds, words inside and as pictures
    p = folder('movies', 'Salt Road (1978)'); words(W + '/salt.srt', 180, 'English inside the film, %d:%02d'); drawn(W + '/salt.sup', 180); marks(W + '/salt.txt', 180, [(0, 'The border'), (60, 'The road'), (120, 'The salt')])
    ff(*pic('1280x720', 180), *tone(440, 180), *tone(880, 180), *tone(220, 180), '-i', W + '/salt.srt', '-i', W + '/salt.sup', '-i', W + '/salt.txt', '-map', '0:v', '-map', '1:a', '-map', '2:a', '-map', '3:a', '-map', '4:s', '-map', '5:s', '-map_chapters', 6, *X,
       '-c:a:0', 'dca', '-strict', '-2', '-ac:a:0', 6, '-b:a:0', '1536k', '-c:a:1', 'ac3', '-ac:a:1', 6, '-c:a:2', 'aac', '-ac:a:2', 2, '-c:s:0', 'srt', '-c:s:1', 'copy', '-metadata:s:a:0', 'language=eng', '-metadata:s:a:1', 'language=hun', '-metadata:s:a:2', 'language=eng', '-metadata:s:a:2', 'title=Commentary',
       '-metadata:s:s:0', 'language=eng', '-metadata:s:s:1', 'language=hun', '-disposition:a:0', 'default', '-disposition:a:1', 0, '-disposition:a:2', 'comment', p + '/Salt Road (1978) 720p DTS.mkv')
def fire():  # HEVC 10 bit, HDR10, E-AC-3 in MKV
    p = folder('movies', 'Kitchen Fire (2023)'); words(p + '/Kitchen Fire (2023).en.srt', 120, 'Hot, at %d:%02d')
    ff(*pic('1920x1080', 120), *tone(440, 120), '-c:v', 'libx265', '-preset', 'ultrafast', '-crf', 32, '-pix_fmt', 'yuv420p10le', '-tag:v', 'hvc1', '-x265-params', 'log-level=error:keyint=72:min-keyint=72:hdr10=1:repeat-headers=1:colorprim=bt2020:transfer=smpte2084:colormatrix=bt2020nc:master-display=G(13250,34500)B(7500,3000)R(34000,16000)WP(15635,16450)L(10000000,1):max-cll=1000,400',
       '-c:a', 'eac3', '-ac', 6, '-metadata:s:a:0', 'language=eng', p + '/Kitchen Fire (2023) HDR 1080p.mkv')
def winters():  # Twenty minutes, for jumping about
    p = folder('movies', 'Seven Winters (2011)'); n = 1200; words(W + '/winters.srt', n, 'Winter, at %d:%02d'); marks(W + '/winters.txt', n, [(0, 'First winter'), (200, 'Second winter'), (480, 'Third winter'), (760, 'Fourth winter'), (1130, 'End credits')])
    ff(*pic('854x480', n), *tone(330, n), '-i', W + '/winters.srt', '-i', W + '/winters.txt', '-map', '0:v', '-map', '1:a', '-map', '2:s', '-map_chapters', 3, *X, '-c:a', 'aac', '-ac', 2, '-c:s', 'srt', '-metadata:s:a:0', 'language=ger', '-metadata:s:s:0', 'language=eng', p + '/Seven Winters (2011).mkv')
def tide(e):  # Episodes with an intro and an end
    p = folder('series', 'Low Tide (2022)/Season 1'); n = 180; words(f'{W}/tide{e}.srt', n, f'Episode {e}, at %d:%02d'); marks(f'{W}/tide{e}.txt', n, [(0, 'Before'), (12, 'Intro'), (42, 'The pier'), (100, 'The water'), (155, 'End credits')])
    ff(*pic('1280x720', n), *tone(300 + 60 * e, n), '-i', f'{W}/tide{e}.srt', '-i', f'{W}/tide{e}.txt', '-map', '0:v', '-map', '1:a', '-map', '2:s', '-map_chapters', 3, *X, '-c:a', 'aac', '-ac', 2, '-c:s', 'srt', '-metadata:s:a:0', 'language=eng', '-metadata:s:s:0', 'language=eng', f'{p}/Low Tide S01E0{e}.mkv')
jobs = [cold, salt, fire, winters, lambda: tide(1), lambda: tide(2), lambda: tide(3)]
with ThreadPoolExecutor(3) as pool:
    for r in [pool.submit(j) for j in jobs]: r.result()
