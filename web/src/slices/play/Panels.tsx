import { useEffect, useRef, type KeyboardEvent, type ReactNode } from 'react';
import { Icon } from '../../kit';
import { B } from './B';
import type { PlayStart } from '../../api/types';

export type Size = 'small' | 'normal' | 'large';
const RATES = [0.75, 1, 1.25, 1.5];
/** Kbit a second, and what that is in an hour. */
const SMALLER: [most: number, height: number, name: string, says: string][] = [[8000, 1080, 'Good', '1080p. 3.6 GB an hour'], [4000, 720, 'Small', '720p. 1.8 GB an hour'], [1500, 480, 'Very small', '480p, for a bad line. 0.7 GB an hour']];
const HOW = { asIs: 'As it is.', repack: 'In a new wrapper.', convert: 'Converted.' };

const Pick = ({ on, name, sub, onClick }: { on: boolean; name: string; sub?: string; onClick: () => void }) => (
  <button type="button" className="wp-pick" role="radio" aria-checked={on} onClick={onClick}><span><b>{name}</b>{sub && <small>{sub}</small>}</span><Icon name="check" /></button>
);

const Choice = <T extends string | number>({ label, items, value, onChange }: { label: string; items: [T, string][]; value: T; onChange: (v: T) => void }) => (
  <div className="seg" role="group" aria-label={label}>{items.map(([k, text]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{text}</button>)}</div>
);

/** Up and down go through a list without choosing: another sound begins the film again. */
function walk(e: KeyboardEvent<HTMLElement>) {
  const way = { ArrowDown: 1, ArrowUp: -1 }[e.key];
  if (!way) return;
  e.preventDefault();
  const all = [...e.currentTarget.querySelectorAll('button')];
  all[all.indexOf(e.target as HTMLButtonElement) + way]?.focus();
}
const List = ({ children, ...label }: { children: ReactNode; 'aria-label'?: string; 'aria-labelledby'?: string }) => <div className="wp-one-of" role="radiogroup" onKeyDown={walk} {...label}>{children}</div>;

function Panel({ title, one, onClose, children }: { title: string; one?: boolean; onClose: () => void; children: ReactNode }) {
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { (box.current!.querySelector<HTMLElement>('[aria-checked="true"]') ?? box.current!.querySelector('button'))?.focus({ preventScroll: true }); }, []);
  return (
    <div ref={box} className={`wp-panel ${one ? 'wp-one' : ''}`} role="dialog" aria-label={title}>
      <header><h2>{title}</h2><B name="Close" sign="close" onClick={onClose} /></header>
      <div className="in">{children}</div>
    </div>
  );
}

/** "English, Dolby Digital 5.1, commentary": what it is called, and then the rest. */
const halves = (name: string): [string, string] => { const i = name.indexOf(', '); return i < 0 ? [name, ''] : [name.slice(0, i), name.slice(i + 2)]; };

export function SoundPanel({ of, sub, size, onSound, onSub, onSize, onClose }: { of: PlayStart; sub: string; size: Size; onSound: (id: string) => void; onSub: (id: string) => void; onSize: (s: Size) => void; onClose: () => void }) {
  return (
    <Panel title="Sound and subtitles" onClose={onClose}>
      <div className="wp-cols">
        <section className="wp-set"><h3 id="wp-hs">Sound</h3><List aria-labelledby="wp-hs">{of.sounds.map((s) => { const [name, rest] = halves(s.name); return <Pick key={s.id} on={s.on} name={name} sub={rest} onClick={() => onSound(s.id)} />; })}{!of.sounds.length && <Pick on name="None in this file" onClick={onClose} />}</List></section>
        <section className="wp-set"><h3 id="wp-hu">Subtitles</h3><List aria-labelledby="wp-hu"><Pick on={!sub} name="None" onClick={() => onSub('')} />{of.subtitles.map((s) => <Pick key={s.id} on={s.id === sub} name={s.name} sub={s.picture ? 'Drawn into the film, so the server converts it' : ''} onClick={() => onSub(s.id)} />)}</List></section>
      </div>
      {of.subtitles.some((s) => s.id === sub && !s.picture) && <div className="wp-line"><span>Size</span><Choice label="Size of the subtitles" items={[['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]} value={size} onChange={onSize} /></div>}
    </Panel>
  );
}

/** The next smaller picture when the line or the server is too slow for this one. undefined: there is none */
export const nextSmaller = (most: number, rate = 0) => [4000, 1500].find((m) => (!most || m < most) && (!rate || m < rate));

/** What the picture of the file is, and what an hour of it needs. Not when this screen gets a new picture anyway, because then that is not what comes. */
const itself = (of: PlayStart, most: number) => [of.facts.filter((f) => !/^\d\.\d$/.test(f)).join(', '), of.rate > 0 && (most > 0 || of.how !== 'convert') && `${Math.max(0.1, of.rate * 0.00045).toFixed(1)} GB an hour`].filter(Boolean).join('. ');
const lines = (facts: string[]) => (facts.includes('4K') ? 2160 : Number(facts.find((f) => /^\d+p$/.test(f))?.slice(0, -1)) || 2160);

export function PicturePanel({ of, most, rate, onMost, onRate, onClose }: { of: PlayStart; most: number; rate: number; onMost: (m: number) => void; onRate: (r: number) => void; onClose: () => void }) {
  // One that needs more than the file itself is no help on a bad line
  const less = SMALLER.filter(([m, h]) => (h <= lines(of.facts) && (!of.rate || m < of.rate)) || m === most);
  return (
    <Panel title="Picture and speed" one onClose={onClose}>
      <List aria-label="Size of the picture">
        <Pick on={!most} name={of.how === 'convert' && !most ? 'As good as it gets' : 'As it is'} sub={itself(of, most)} onClick={() => onMost(0)} />
        {less.map(([m, , name, says]) => <Pick key={m} on={most === m} name={name} sub={says} onClick={() => onMost(m)} />)}
      </List>
      <div className="wp-line"><span>Speed</span><Choice label="Speed" items={RATES.map((r) => [r, r === 1 ? 'Normal' : String(r)])} value={rate} onChange={onRate} /></div>
      <p className="wp-how"><b>{HOW[of.how]}</b> {of.why.join(' ')}</p>
    </Panel>
  );
}
