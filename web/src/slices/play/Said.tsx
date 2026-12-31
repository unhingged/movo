import { useEffect, useRef } from 'react';
import type { PlaySubtitle } from '../../api/types';
import { lines } from './lines';

/** What is said, drawn by movo, so that it moves away from the controls and is as large as somebody wants. On an iPhone in full screen the phone draws it itself. */
export function Said({ film: v, of, size, shift }: { film: HTMLVideoElement; of: PlaySubtitle | undefined; size: string; /** Seconds later than the file says */ shift: number }) {
  const box = useRef<HTMLParagraphElement>(null), url = of?.url, moves = useRef<(seconds: number) => void>(undefined);
  useEffect(() => {
    const p = box.current!;
    if (!url) return;
    const { list, shift: move, leave } = lines(v, url);
    moves.current = move;
    const show = () => {
      const cues = [...(list.activeCues ?? [])] as VTTCue[], up = cues.some((c) => typeof c.line === 'number' && (c.snapToLines ? c.line >= 0 && c.line < 5 : c.line < 40));
      const line = cues.length ? document.createElement('span') : null;
      cues.forEach((c, i) => { if (i) line!.append('\n'); line!.append(c.getCueAsHTML()); });
      p.toggleAttribute('data-top', up);
      p.replaceChildren(...(line?.textContent?.trim() ? [line] : []));
    };
    const phone = () => { list.mode = 'showing'; }, page = () => { list.mode = 'hidden'; };
    list.addEventListener('cuechange', show);
    v.addEventListener('webkitbeginfullscreen', phone);
    v.addEventListener('webkitendfullscreen', page);
    return () => {
      list.removeEventListener('cuechange', show);
      v.removeEventListener('webkitbeginfullscreen', phone);
      v.removeEventListener('webkitendfullscreen', page);
      moves.current = undefined;
      leave();
      p.replaceChildren();
    };
  }, [v, url]);
  useEffect(() => { moves.current?.(shift); }, [url, shift]);
  return <p ref={box} className="wp-subs" data-size={size} aria-hidden="true" />;
}
