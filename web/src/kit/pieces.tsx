import type { CSSProperties, ReactNode } from 'react';
import { useEffect, useState } from 'react';
import type { RequestState } from '../api/types';
import { calm } from '../theme';
import { ICONS, type IconName } from './icons';
import { REGULARS } from './regulars';
import { say, type Step, type Tone } from './say';
import { hue } from './text';

/** An icon is quiet unless it stands alone: then it needs a label. */
export const Icon = ({ name, label, className = '' }: { name: IconName; label?: string; className?: string }) => (
  <svg className={`i ${className}`} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} dangerouslySetInnerHTML={{ __html: ICONS[name] }} />
);

/** size: s is 40 px, m is 64 px, otherwise it fills its place. land: the pressed poster flies here. quiet: the title stands next to it. none: there is no picture, so movo's own cover comes at once. */
export function Poster({ id, title, size = '', land, quiet, none, className = '', children }: { id: string; title: string; size?: 's' | 'm' | ''; land?: boolean; quiet?: boolean; none?: boolean; className?: string; children?: ReactNode }) {
  const [missing, setFailed] = useState<string>(), failed = none ? id : missing;
  return (
    <span className={`poster ${size} ${className}`} data-p={id} data-land={land || undefined} style={{ '--h': hue(id, 31, 7) } as CSSProperties} {...(failed === id && !quiet ? { role: 'img', 'aria-label': title } : {})}>
      <b aria-hidden="true">{title}</b>
      {failed !== id && <img src={`/api/art/${encodeURIComponent(id)}/poster`} alt={quiet ? '' : title} loading={land ? 'eager' : 'lazy'} onError={() => setFailed(id)} />}
      {children}
    </span>
  );
}

const FRAMES = ['Asked', 'Approved', 'Found', 'Downloading', 'Ready'];
const AT: Record<RequestState, number> = { asked: 0, declined: 0, approved: 1, searching: 1, nothing: 1, found: 2, downloading: 3, importing: 3, ready: 4 };

/** The five frames: where a title is on its way home. The same strip everywhere in movo. big: with words, for a page of its own. */
export function Frames({ of: r, big }: { of: Step & { id?: string; titleId?: string }; big?: boolean }) {
  const { tone, text } = say(r), full = r.state === 'ready', now = AT[r.state];
  return (
    <span className={`frames ${big ? 'big' : ''} ${tone} ${full ? 'full' : ''}`} role="img" aria-label={text} data-f={r.id} data-t={r.titleId} data-n={full ? 5 : now}>
      {FRAMES.map((name, i) => {
        const done = i < now || full;
        return (
          <span key={name} className={done ? 'done' : i === now ? 'now' : ''} style={{ '--p': `${i === 3 && r.state === 'downloading' ? r.percent : i <= now ? 100 : 0}%` } as CSSProperties}>
            <i>{big && done && <Icon name={i === 4 ? 'play' : 'check'} />}</i>
            {big && <em>{name}</em>}
          </span>
        );
      })}
    </span>
  );
}

export const Tag = ({ tone = 'off', icon, children }: { tone?: Tone; icon?: IconName; children: ReactNode }) => (
  <span className={`tag ${tone}`}>
    {icon && <Icon name={icon} />}
    {children}
  </span>
);

/** Where a request is, as a tag. */
export function Status({ of }: { of: Step }) {
  const s = say(of);
  return <Tag tone={s.tone} icon={s.icon}>{s.text}</Tag>;
}

/** Somebody here: the picture they chose, or their letter. The name stands next to it or is said by what it is in, so nobody hears it twice. A picture this page doesn't know, from a newer movo, is the letter too. Actors have no picture. */
export function Face({ of: p }: { of: { id: string; name: string; picture?: string | null } }) {
  const now = p.picture && REGULARS.has(p.picture) ? p.picture : null, [seen, setSeen] = useState<{ id: string; now: string | null; n: number; was?: string | null }>({ id: p.id, now, n: 0 });
  // The same person with another picture: the old one lies over the new one until it has closed (faces.css)
  if (seen.id !== p.id || seen.now !== now) setSeen({ id: p.id, now, n: seen.n + 1, was: seen.id === p.id && !calm() ? seen.now : undefined });
  useEffect(() => { const t = seen.n && setTimeout(() => setSeen((s) => ({ ...s, was: undefined })), 300); return () => clearTimeout(t); }, [seen.n]);
  const draw = (pic: string | null) => (pic ? <svg viewBox="0 0 120 120"><use href={`#av-${pic}`} /></svg> : [...p.name][0]);
  return (
    <span className={now ? 'face pic' : 'face'} data-pic={now ?? undefined} aria-hidden="true" style={{ '--h': hue(p.id, 47, 40) } as CSSProperties}>
      {draw(now)}
      {seen.was !== undefined && <span key={seen.n} className={seen.was ? 'face-was' : 'face-was letter'}>{draw(seen.was)}</span>}
    </span>
  );
}

export const Code = ({ children }: { children: ReactNode }) => <code className="mono">{children}</code>;

const NOTE: Record<Tone, IconName> = { ready: 'checkcircle', need: 'warn', fail: 'stop', run: 'info', off: 'info' };

/** Something to know on this page. need and fail are read out at once. */
export const Note = ({ tone = 'off', title, children, actions }: { tone?: Tone; title: ReactNode; children?: ReactNode; actions?: ReactNode }) => (
  <div className={`note ${tone}`} role={tone === 'fail' || tone === 'need' ? 'alert' : 'status'}>
    <Icon name={NOTE[tone]} />
    <div>
      <b>{title}</b>
      {children && <p>{children}</p>}
      {actions && <div className="acts">{actions}</div>}
    </div>
  </div>
);

