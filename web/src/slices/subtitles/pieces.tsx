import { useState, type ReactNode } from 'react';
import type { SubtitleCredit, SubtitleLanguage, SubtitleLine, TitleKind, TrialStep } from '../../api/types';
import { Icon, Row, Toggle, type Tone } from '../../kit';
import { useSubs, type Spot } from './api';
import { few, inOrder, moment } from './words';
import '../catalogue/catalogue.css';
import '../catalogue/title.css';
import '../downloads/downloads.css';
import '../indexers/indexers.css';
import '../notify/notify.css';
import '../people/people.css';
import '../requests/requests.css';
import './subtitles.css';

export const Badge = ({ code, tone }: { code: string; tone?: Tone }) => <span className={`glyph sb-lang ${tone && tone !== 'off' ? tone : ''}`} aria-hidden="true">{code.toUpperCase()}</span>;

/** OpenSubtitles asks every app to say this wherever subtitles are searched or picked. */
export function Credit({ of }: { of?: SubtitleCredit }) {
  const mine = useSubs().data?.credit, c = of ?? mine;
  return c && <p className="sb-credit">{c.text} <a href={c.url} target="_blank" rel="noopener noreferrer">{c.name}</a></p>;
}

/** The words on a picture, the way they look on the TV. An episode has a picture of its own, a film gives its poster, out of focus. */
export const Still = ({ id, at, kind, line, lang }: { id: string; at?: Spot | null; kind: TitleKind; line: SubtitleLine; lang: string }) => (
  <figure className={`sb-still ${at ? 'sharp' : ''}`} style={{ '--pic': `url('/api/art/${encodeURIComponent(id)}/${at ? `${at.season}/${at.episode}` : 'poster'}')` } as React.CSSProperties}>
    <i /><figcaption lang={lang}>{line.text}</figcaption>{line.at > 0 && <small>{moment(line.at, kind)}</small>}
  </figure>
);

export interface Tick { text: ReactNode; say?: ReactNode; state: 'ok' | 'bad' | 'run' | '' }
export const Ticked = ({ of }: { of: Tick[] }) => (
  <ol className="co-steps" aria-live="polite">
    {of.map((s, i) => <li key={i} className={s.state} data-k={`t${i}`}><span>{s.state === 'ok' ? <Icon name="check" label="Done" /> : s.state === 'bad' && <Icon name="close" label="Failed" />}</span><div><b>{s.text}</b>{s.say && <small>{s.say}</small>}</div></li>)}
  </ol>
);
export const ticks = (of: TrialStep[]): Tick[] => of.map((s) => ({ text: s.text, say: s.say, state: s.ok ? 'ok' : 'bad' }));

/** Languages to switch. The last one stays, because without any there is nothing to look for. */
export function Chips({ all, chosen, onChange }: { all: SubtitleLanguage[]; chosen: string[]; onChange: (codes: string[]) => void }) {
  const [more, setMore] = useState(false), some = few(all, chosen);
  return (
    <div className="sb-chips" role="group" aria-label="Languages">
      {(more ? inOrder(all) : some).map(({ code, name }) => { const on = chosen.includes(code); return <button key={code} type="button" className="si-chip" data-k={`ch-${name}`} aria-pressed={on} disabled={on && chosen.length < 2} onClick={() => onChange(on ? chosen.filter((c) => c !== code) : [...chosen, code])}>{on && <Icon name="check" />}{name}</button>; })}
      {!more && some.length < all.length && <button type="button" className="si-chip" data-k="ch-more" onClick={() => setMore(true)}><Icon name="plus" />More languages</button>}
    </div>
  );
}

export const Switch = ({ title, sub, on, busy, onChange }: { title: string; sub?: ReactNode; on: boolean; busy?: boolean; onChange: (on: boolean) => void }) => <Row title={title} sub={sub} trail={<Toggle label={title} on={on} disabled={busy} onChange={onChange} />} />;
export const End = ({ children, className = '' }: { children: ReactNode; className?: string }) => <p className={`soft sb-end ${className}`}>{children}</p>;
