import { useEffect, useRef, type ReactNode } from 'react';
import { Button, Icon } from '../../kit';
import type { PlayEven, PlayFind, PlayStart } from '../../api/types';
import { EVENS } from './even';
import type { Sign } from './icons';

export type MenuName = 'speed' | 'sound' | 'subs';
export type Size = 'small' | 'normal' | 'large';
/** The three signs of the pill, each with a menu of its own. */
export const MENUS: [name: MenuName, sign: Sign, says: string, key?: string][] = [['speed', 'gauge', 'Speed and picture'], ['sound', 'wave', 'Sound', 'A'], ['subs', 'captions', 'Subtitles', 'S']];

const RATES = [0.75, 1, 1.25, 1.5], SIZES: [Size, string][] = [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']];
/** Kbit a second, and what that is in an hour. */
const SMALLER: [most: number, height: number, name: string, says: string][] = [[8000, 1080, 'Good', '1080p. 3.6 GB an hour'], [4000, 720, 'Small', '720p. 1.8 GB an hour'], [1500, 480, 'Very small', '480p, for a bad line. 0.7 GB an hour']];
const HOW = { asIs: 'As it is.', repack: 'In a new wrapper.', convert: 'Converted.' };

const Pick = ({ on, name, sub, onClick }: { on: boolean; name: string; sub?: string; onClick: () => void }) => (
  <button type="button" className="wp-pick" role="radio" aria-checked={on} onClick={onClick}><span><b>{name}</b>{sub && <small>{sub}</small>}</span><Icon name="check" /></button>
);
const Few = ({ label, children }: { label: string; children: ReactNode }) => <div className="wp-few" role="radiogroup" aria-label={label}>{children}</div>;
const Seg = <T extends string | number>({ label, items, value, onChange }: { label: string; items: [T, string][]; value: T; onChange: (v: T) => void }) => (
  <div className="seg" role="group" aria-label={label}>{items.map(([k, text]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{text}</button>)}</div>
);

/** It grows out of its sign. It stays in the page when it is closed, so it can fade. */
export function Menu({ kind, open, children }: { kind: MenuName; open: boolean; children: ReactNode }) {
  const box = useRef<HTMLElement>(null), stood = useRef<[on: Element, nr: number] | null>(null), i = MENUS.findIndex(([k]) => k === kind);
  // Says at its lower end whether there is more further down
  const more = () => { const n = box.current, x = n?.firstElementChild; /* The film began anew, and this is on its way out */ if (n && x) n.toggleAttribute('data-more', x.scrollHeight - x.scrollTop - x.clientHeight > 6); };
  useEffect(() => {
    if (!open) return;
    const n = box.current!, inner = n.firstElementChild!, eye = new ResizeObserver(more);
    inner.scrollTop = 0;
    (n.querySelector<HTMLElement>('[aria-checked="true"], [aria-pressed="true"]') ?? n.querySelector('button'))?.focus({ preventScroll: true });
    eye.observe(inner);
    return () => eye.disconnect();
  }, [open]);
  useEffect(() => {
    if (!open) return;
    more();
    // What was pressed is gone now, such as "Another language": whoever uses the keys stands at what came in its place
    const [on, nr] = stood.current ?? [], all = box.current!.querySelectorAll('button');
    if (on && !on.isConnected && document.activeElement === document.body) (all[nr!] ?? all[all.length - 1])?.focus({ preventScroll: true });
  });
  return <aside ref={box} className="wn-menu wn-glass thick new" role="dialog" aria-label={MENUS[i]![2]} hidden={!open} onFocus={(e) => { stood.current = [e.target, [...box.current!.querySelectorAll('button')].indexOf(e.target as unknown as HTMLButtonElement)]; }} style={{ '--from': `${(MENUS.length - 1 - i) * 46 + 26}px` } as React.CSSProperties}><div className="in" onScroll={more}>{children}</div></aside>;
}

/** "English, Dolby Digital 5.1, commentary": what it is called, and then the rest. */
const halves = (name: string): [string, string] => { const i = name.indexOf(', '); return i < 0 ? [name, ''] : [name.slice(0, i), name.slice(i + 2)]; };

/** An older movo doesn't say how even it is, and some films can't have it: then only the sounds are here. */
export const SoundMenu = ({ of, onSound, onEven, onClose }: { of: PlayStart; onSound: (id: string) => void; onEven: (even: PlayEven) => void; onClose: () => void }) => (
  <><h4>Sound</h4><Few label="Sound">{of.sounds.map((s) => { const [name, rest] = halves(s.name); return <Pick key={s.id} on={s.on} name={name} sub={rest} onClick={() => onSound(s.id)} />; })}{!of.sounds.length && <Pick on name="None in this file" onClick={onClose} />}</Few>
    {of.even && of.sounds.length > 0 && <><h4>Even sound</h4><Seg label="Even sound" items={EVENS} value={of.even} onChange={onEven} /><p className="wp-how wp-even">Loud parts get quieter, voices get clearer.</p></>}</>
);

/** A language that is missing. movo looks for it while the film goes on. */
function Find({ of: { language, state, why }, onFind }: { of: PlayFind; onFind: (code: string) => void }) {
  if (state === 'looking') return <p className="wp-find" role="status"><i className="spin" /><span><b>{`Looking for ${language.name}`}</b><small>You can go on watching meanwhile.</small></span></p>;
  if (state === 'waits') return <p className="wp-find"><Icon name="search" /><span><b>{language.name}</b>{why && <small>{why}</small>}</span></p>;
  return <button type="button" className="wp-find" onClick={() => onFind(language.code)}><Icon name="search" /><span><b>{`Find ${language.name}`}</b><small>{state === 'none' && why ? why : 'movo looks for some that fit this copy.'}</small></span></button>;
}

/** shift: how many seconds later they come. all: every language can be looked for, not only those that somebody reads. */
export function SubsMenu({ of, sub, size, shift, all, onSub, onSize, onShift, onFind, onAll }: { of: PlayStart; sub: string; size: Size; shift: number; all: boolean; onSub: (id: string) => void; onSize: (s: Size) => void; onShift: (by: number) => void; onFind: (code: string) => void; onAll: () => void }) {
  const finds = of.finds ?? [], shown = finds.filter((f) => f.reads || all || f.state === 'looking');
  return (
    <>
      <h4>Subtitles</h4>
      <Few label="Subtitles"><Pick on={!sub} name="None" onClick={() => onSub('')} />{of.subtitles.map((s) => <Pick key={s.id} on={s.id === sub} name={s.name} sub={s.fresh ? 'movo found them just now' : s.picture ? 'Drawn into the film, so the server converts it' : ''} onClick={() => onSub(s.id)} />)}</Few>
      {finds.length > 0 && <div className="wp-few wp-finds">{shown.map((f) => <Find key={f.language.code} of={f} onFind={onFind} />)}{finds.length > shown.length && <button type="button" className="wp-find" onClick={onAll}><Icon name="plus" /><span><b>Another language</b></span></button>}</div>}
      {of.subtitles.some((s) => s.id === sub && !s.picture) && (
        <>
          <h4>Their size</h4><Seg label="Size of the subtitles" items={SIZES} value={size} onChange={onSize} />
          <h4>When they come</h4><div className="wp-when"><Button onClick={() => onShift(-0.5)}>Earlier</Button><output>{shift ? `${Math.abs(shift)} s ${shift < 0 ? 'earlier' : 'later'}` : 'As they are'}</output><Button onClick={() => onShift(0.5)}>Later</Button></div>
        </>
      )}
    </>
  );
}

/** The next smaller picture when the line or the server is too slow for this one. undefined: there is none */
export const nextSmaller = (most: number, rate = 0) => [4000, 1500].find((m) => (!most || m < most) && (!rate || m < rate));

/** What the picture of the file is, and what an hour of it needs. Not when this screen gets a new picture anyway, because then that is not what comes. */
const itself = (of: PlayStart, most: number) => [of.facts.filter((f) => !/^\d\.\d$/.test(f)).join(', '), of.rate > 0 && (most > 0 || of.how !== 'convert') && `${Math.max(0.1, of.rate * 0.00045).toFixed(1)} GB an hour`].filter(Boolean).join('. ');
const lines = (facts: string[]) => (facts.includes('4K') ? 2160 : Number(facts.find((f) => /^\d+p$/.test(f))?.slice(0, -1)) || 2160);

/** Why it plays the way it does. The server says "this screen", because it says the same to a TV. */
const whyOf = (of: PlayStart, most: number) => (of.how === 'asIs' ? 'This browser can play the file, so the server only sends it.' : of.how === 'convert' && most > 0 ? 'You chose a smaller picture, so the server makes it while you watch.' : of.why.join(' ').replaceAll('This screen', 'This browser').replaceAll('this screen', 'this browser'));

export function SpeedMenu({ of, most, rate, onMost, onRate }: { of: PlayStart; most: number; rate: number; onMost: (m: number) => void; onRate: (r: number) => void }) {
  // One that needs more than the file itself is no help on a bad line
  const less = SMALLER.filter(([m, h]) => (h <= lines(of.facts) && (!of.rate || m < of.rate)) || m === most);
  return (
    <>
      <h4>Speed</h4><Seg label="Speed" items={RATES.map((r) => [r, r === 1 ? 'Normal' : String(r)])} value={rate} onChange={onRate} />
      <h4>Picture</h4>
      <Few label="Size of the picture">
        <Pick on={!most} name={of.how === 'convert' && !most ? 'As good as it gets' : 'As it is'} sub={itself(of, most)} onClick={() => onMost(0)} />
        {less.map(([m, , name, says]) => <Pick key={m} on={most === m} name={name} sub={says} onClick={() => onMost(m)} />)}
      </Few>
      <p className="wp-how"><b>{HOW[of.how]}</b> {whyOf(of, most)}</p>
    </>
  );
}
