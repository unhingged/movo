import { memo, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { calm } from '../theme';
import type { IconName } from './icons';
import { Icon } from './pieces';
import { kept, useWall } from './wall';

type Look = 'room' | 'grey' | 'film' | 'strip';

/**
 * A page with nothing on it. look: "room" is the round room of covers, "grey" the same in black and white, for the library, where a colourful cover could pass for
 * a film that is here. "film" is the strip of lines, "strip" a short one that stands still, for filters, searches and windows. Without a look it stays plain:
 * something didn't load, is gone or is locked. The words never wait for a picture, and the pictures are only decoration.
 */
export function Empty({ icon, title, children, action, look }: { icon: IconName; title: string; children?: ReactNode; action?: ReactNode; look?: Look }) {
  const words = <><h2>{title}</h2><p>{children}</p>{action}</>;
  if (!look) return <div className="empty"><Icon name={icon} />{words}</div>;
  return <div className={`em em-${look}`} data-k="em"><Pictures look={look}><div className="em-say">{words}</div></Pictures></div>;
}

const PLACES = 12, times = <T,>(n: number, f: (i: number) => T) => Array.from({ length: n }, (_, i) => f(i));

function Pictures({ look, children }: { look: Look; children: ReactNode }) {
  // With fewer covers they hang far apart, and the places between them stay grey
  const wall = useWall(60_000) ?? [], n = Math.min(wall.length, PLACES), all = times(PLACES, (i) => ((i * n) % PLACES < n ? wall[Math.floor((i * n) / PLACES)]!.id : '')).join(' ');
  if (look === 'strip') return <><div className="em-short" aria-hidden="true"><Lines of={all} /></div>{children}</>;
  if (look === 'film') return <><div className="em-band" aria-hidden="true"><Reel of={all} /></div>{children}</>;
  return <><Ring of={all} ahead={0} />{children}<Ring of={all} ahead={6} className="low" /></>;
}

/** It goes on where it was, and stands while nobody sees it: in a tab behind others, under a window, and with less movement. */
function useGoing(frames: PropertyIndexedKeyframes, duration: number) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const page = ref.current!.closest<HTMLElement>('.page'), going = ref.current!.animate(frames, { duration, iterations: Infinity });
    going.currentTime = calm() ? 0 : performance.now();
    const rest = () => { if (document.hidden || calm() || page?.inert) going.pause(); else going.play(); };
    rest();
    const watch = new MutationObserver(rest);
    if (page) watch.observe(page, { attributeFilter: ['inert'] });
    watch.observe(document.documentElement, { attributeFilter: ['data-motion'] });
    document.addEventListener('visibilitychange', rest);
    // The movement itself stays: the page fades out after React has let go of it, and it shouldn't jump on the way
    return () => { watch.disconnect(); document.removeEventListener('visibilitychange', rest); };
  }, []);
  return ref;
}

// ---------- The round room ----------

/** 24 places, so every cover hangs there twice. The lower ring is half a round ahead: what is above isn't below. Once around in four minutes. */
const Ring = memo(function Ring({ of, ahead, className = '' }: { of: string; ahead: number; className?: string }) {
  const ids = of.split(' '), ref = useGoing({ rotate: ['y 0deg', 'y -360deg'] }, 240_000);
  return (
    <div className={`em-wall ${className}`} aria-hidden="true">
      <div>
        <div className="em-ring" ref={ref}>
          {times(24, (i) => { const id = ids[(i + ahead) % PLACES]; return <i key={i} style={{ '--i': i } as CSSProperties}>{id && <img key={id} src={kept(id)} alt="" onLoad={(e) => { e.currentTarget.dataset.moOn = ''; }} />}</i>; })}
        </div>
      </div>
    </div>
  );
});

// ---------- The film in lines ----------

/* 72 lines: every cover is three of its own columns of colour, twice, each time others. Below them the same lines in grey */
const WIDE = [15, 9, 21, 7, 12, 18, 6, 14, 10, 24, 8, 13], COLUMN = [20, 46, 70, 32, 58, 11], HIGH = 80;
let sum = 0;
const LINES = times(72, (i) => { const w = WIDE[(i * 5) % 12]!; sum += w; return { at: sum - w, w, of: Math.floor(i / 3) % PLACES, x: COLUMN[(i % 3) + (i < 36 ? 0 : 3)]!, g: (i * 7) % 10 }; });
const part = (n: number) => `${+((n / sum) * 100).toFixed(3)}%`, GREY = `linear-gradient(90deg, ${LINES.map((l) => `var(--g${l.g}) ${part(l.at)} ${part(l.at + l.w)}`).join(', ')})`;

/* A cover, 90 columns wide and ten rows high, so nothing is left of it but where its colours are */
function cut(from: CanvasImageSource, height: number) {
  const c = Object.assign(document.createElement('canvas'), { width: 90, height }), g = c.getContext('2d')!;
  g.imageSmoothingQuality = 'high'; g.drawImage(from, 0, 0, 90, height);
  return c;
}
const small = new Map<string, Promise<HTMLCanvasElement | null>>();
function shrink(id: string) {
  let c = small.get(id);
  if (!c) { const i = new Image(); i.src = kept(id); small.set(id, (c = i.decode().then(() => cut(cut(i, 40), 10), () => { small.delete(id); return null; }))); }
  return c;
}
async function paint(c: HTMLCanvasElement, of: string, still: () => boolean) {
  const all = await Promise.all(of.split(' ').map((id) => (id ? shrink(id) : null)));
  if (!still() || !all.some(Boolean)) return;
  const g = c.getContext('2d')!; g.clearRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high';
  for (const l of LINES) { const from = all[l.of]; if (from) g.drawImage(from, l.x, 0, 1, 10, l.at * 3, 0, l.w * 3, c.height); }
  c.dataset.moOn = '';
}

const Lines = memo(function Lines({ of }: { of: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => { let here = true; void paint(ref.current!, of, () => here); return () => { here = false; }; }, [of]);
  return <i className="em-lines" style={{ backgroundImage: GREY }}><canvas ref={ref} width={sum * 3} height={HIGH} /></i>;
});

/** Four times the same strip, so it is long enough for the widest window. About 4 points a second. */
const Reel = memo(function Reel({ of }: { of: string }) {
  const ref = useGoing({ translate: ['0', '-25%'] }, 350_000);
  return <div className="em-reel" ref={ref}>{times(4, (i) => <Lines key={i} of={of} />)}</div>;
});
