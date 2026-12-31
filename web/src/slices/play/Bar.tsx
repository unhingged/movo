import { useRef, useState, type PointerEvent } from 'react';
import type { PlayChapter, PlayStrip } from '../../api/types';
import { Cut, useSheets } from './Cut';
import { clamp, time } from './words';

/** How far the small picture may stand past the ends of the bar. */
const BEYOND = 56;

/** The way through the film. It can be pulled, and shows what is there under the pointer before: a small picture, the time and the chapter. */
export function Bar({ at, had, length, chapters, strip, series, onPull, onSeek }: { at: number; had: number; length: number; chapters: PlayChapter[]; strip: PlayStrip | null; series: boolean; onPull: (at: number | null) => void; onSeek: (at: number) => void }) {
  const bar = useRef<HTMLDivElement>(null), peek = useRef<HTMLSpanElement>(null), pull = useRef<number | null>(null), [over, setOver] = useState<number | null>(null), [pulled, setPulled] = useState(false);
  const chapter = (s: number) => chapters.findLast((c) => c.at <= s)?.name ?? '', part = (s: number) => clamp(length ? s / length : 0, 0, 1);
  const find = (e: PointerEvent) => { const r = bar.current!.getBoundingClientRect(); return clamp((e.clientX - r.left) / r.width, 0, 1) * length; };
  const drop = () => { if (pull.current === null) return; const to = pull.current; pull.current = null; setPulled(false); setOver(null); onPull(null); onSeek(to); };
  const w = bar.current?.offsetWidth ?? 0, p = peek.current?.offsetWidth ?? 0, now = chapter(at);
  useSheets(strip, over);
  return (
    <div
      ref={bar} className="wp-bar" role="slider" tabIndex={0} data-on={pulled || undefined} aria-label={`Place in ${series ? 'the episode' : 'the film'}`} aria-valuemin={0} aria-valuemax={Math.round(length)} aria-valuenow={Math.round(at)}
      aria-valuetext={`${time(at)} of ${time(length)}${now ? `, ${now}` : ''}`}
      onPointerDown={(e) => { if (e.button) return; e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); pull.current = find(e); setPulled(true); setOver(pull.current); onPull(pull.current); }}
      onPointerMove={(e) => { const s = find(e); if (pull.current !== null) { pull.current = s; onPull(s); setOver(s); } else if (e.pointerType === 'mouse') setOver(s); }}
      onPointerUp={drop} onPointerCancel={drop} onPointerLeave={() => { if (pull.current === null) setOver(null); }}
    >
      <span className="wp-track">
        <i className="wp-had" style={{ transform: `scaleX(${part(had).toFixed(5)})` }} /><i className="wp-seen" style={{ transform: `scaleX(${part(at).toFixed(5)})` }} />
        {chapters.filter((c) => c.at > 0 && c.at < length).map((c) => <em key={c.at} style={{ left: `${(part(c.at) * 100).toFixed(3)}%` }} />)}
      </span>
      <span className="wp-knob"><b style={{ left: `${(part(at) * 100).toFixed(3)}%` }} /></span>
      <span ref={peek} className="wp-peek" data-on={over !== null || undefined} aria-hidden="true" style={{ transform: `translateX(${clamp(part(over ?? at) * w - p / 2, -BEYOND, Math.max(0, w - p + BEYOND)).toFixed(1)}px)` }}>{strip && <i className="wp-cut">{over !== null && <Cut of={strip} at={over} />}</i>}<b>{time(over ?? at)}</b><small>{chapter(over ?? at)}</small></span>
    </div>
  );
}
