import { useEffect, useRef } from 'react';
import type { PlaySubtitle } from '../../api/types';

/** What is said, drawn by movo, so that it moves away from the controls and is as large as somebody wants. On an iPhone in full screen the phone draws it itself. */
export function Said({ film: v, of, size }: { film: HTMLVideoElement; of: PlaySubtitle | undefined; size: string }) {
  const box = useRef<HTMLParagraphElement>(null), url = of?.url;
  useEffect(() => {
    const p = box.current!;
    if (!url) return;
    const t = Object.assign(document.createElement('track'), { kind: 'subtitles', label: of.name, src: url });
    v.append(t);
    const show = () => {
      const cues = [...(t.track.activeCues ?? [])] as VTTCue[], up = cues.some((c) => typeof c.line === 'number' && (c.snapToLines ? c.line >= 0 && c.line < 5 : c.line < 40));
      const line = cues.length ? document.createElement('span') : null;
      cues.forEach((c, i) => { if (i) line!.append('\n'); line!.append(c.getCueAsHTML()); });
      p.toggleAttribute('data-top', up);
      p.replaceChildren(...(line?.textContent?.trim() ? [line] : []));
    };
    const phone = () => { t.track.mode = 'showing'; }, page = () => { t.track.mode = 'hidden'; };
    page();
    t.track.addEventListener('cuechange', show);
    t.addEventListener('load', show);
    v.addEventListener('webkitbeginfullscreen', phone);
    v.addEventListener('webkitendfullscreen', page);
    return () => {
      t.track.removeEventListener('cuechange', show);
      v.removeEventListener('webkitbeginfullscreen', phone);
      v.removeEventListener('webkitendfullscreen', page);
      t.track.mode = 'disabled';
      t.remove();
      p.replaceChildren();
    };
  }, [v, url]);
  return <p ref={box} className="wp-subs" data-size={size} aria-hidden="true" />;
}
