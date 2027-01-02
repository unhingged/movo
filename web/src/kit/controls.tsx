import { useId, type HTMLInputAutoCompleteAttribute, type HTMLInputTypeAttribute, type KeyboardEvent, type MouseEventHandler, type ReactNode } from 'react';
import { Go } from './Go';
import type { IconName } from './icons';
import { Icon } from './pieces';
import type { Tone } from './say';

interface ButtonProps {
  children?: ReactNode;
  icon?: IconName;
  /** The one thing this view is for. One per view. */
  main?: boolean;
  /** Deletes, or can't be taken back. */
  danger?: boolean;
  /** No capsule until the pointer is on it. */
  plain?: boolean;
  /** Only an icon: needs a label. */
  round?: boolean;
  big?: boolean;
  wide?: boolean;
  /** At work: shows a spinner and can't be pressed again. */
  busy?: boolean;
  disabled?: boolean;
  label?: string;
  /** A page in movo. */
  to?: string;
  /** Another site: opens in a new tab. */
  href?: string;
  /** Sends the form of this id, or the form it is in. */
  submit?: boolean | string;
  onClick?: MouseEventHandler<HTMLElement>;
  /** It does something to its row: when that row leaves, a tick rides along. For Approve. */
  tick?: boolean;
  /** Goes one page back. The page that comes knows it by this. */
  back?: boolean;
  /** The key that does the same, shown quietly at the end. */
  hint?: string;
  className?: string;
}

export function Button({ children, icon, main, danger, plain, round, big, wide, busy, disabled, label, to, href, submit, onClick, tick, back, hint, className = '' }: ButtonProps) {
  const cls = ['b', main && 'main', danger && 'danger', plain && 'plain', round && 'round', big && 'big', wide && 'wide', busy && 'busy', className].filter(Boolean).join(' ');
  const inner = <>{busy ? <i className="spin" /> : icon && <Icon name={icon} />}{children != null && <span>{children}</span>}{hint && <kbd aria-hidden="true">{hint}</kbd>}</>;
  if (to) return <Go to={to} className={cls} aria-label={label} onClick={onClick}>{inner}</Go>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cls} aria-label={label} onClick={onClick}>{inner}</a>;
  return <button type={submit ? 'submit' : 'button'} form={typeof submit === 'string' ? submit : undefined} className={cls} disabled={disabled || busy} aria-busy={busy || undefined} aria-label={label} data-tick={tick || undefined} data-back={back || undefined} onClick={onClick}>{inner}</button>;
}

interface RowProps {
  title: ReactNode;
  sub?: ReactNode;
  /** An icon in a small square, or anything else in its place: a Poster, a Face. */
  icon?: IconName;
  img?: ReactNode;
  tone?: Tone;
  /** What stands at the end. A row that can be pressed can't have a button or a switch in it. */
  trail?: ReactNode;
  to?: string;
  /** Another website, in a new tab. */
  href?: string;
  onClick?: () => void;
  /** The arrow at the end. On by itself when the row can be pressed. */
  chevron?: boolean;
  label?: string;
  /** Its name for moving: the same row in another place or list goes there. When left out, its address, or its title for a row that opens something. */
  k?: string;
  className?: string;
}

export function Row({ title, sub, icon, img, tone, trail, to, href, onClick, chevron = !!(to || onClick), label, k = to ?? (onClick && typeof title === 'string' ? `r-${title.replace(/\d+/g, '').trim()}` : undefined), className = '' }: RowProps) {
  const cls = `row ${className}`;
  const inner = (
    <>
      {img ?? (icon && <span className={tone ? `glyph ${tone}` : 'glyph'}><Icon name={icon} /></span>)}
      <span className="body"><b>{title}</b>{sub && <small>{sub}</small>}</span>
      {trail && <span className="trail">{trail}</span>}
      {chevron && <Icon name="next" />}
    </>
  );
  if (to) return <Go to={to} className={cls} aria-label={label} data-k={k} onClick={onClick}>{inner}</Go>;
  if (href) return <a href={href} target="_blank" rel="noopener noreferrer" className={cls} aria-label={label} data-k={k} onClick={onClick}>{inner}</a>;
  if (onClick) return <button type="button" className={cls} aria-label={label} data-k={k} onClick={onClick}>{inner}</button>;
  return <div className={cls} data-k={k}>{inner}</div>;
}

/** Rows on one card, with a heading over it and a sentence under it. */
export const Group = ({ head, foot, k = typeof head === 'string' ? head.replace(/\d+/g, '').trim() : undefined, children, className = '' }: { head?: ReactNode; foot?: ReactNode; k?: string; children: ReactNode; className?: string }) => (
  <section className={`group ${className}`} data-k={k && `g-${k}`}>
    {head && <h2>{head}</h2>}
    <div className="rows">{children}</div>
    {foot && <p className="foot">{foot}</p>}
  </section>
);

interface FieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** An example of what to type. Not the only place for something people need to know: it goes away. */
  hint?: string;
  help?: ReactNode;
  error?: ReactNode;
  /** Makes it a menu: [value, what it says]. */
  options?: [value: string, text: string][];
  type?: HTMLInputTypeAttribute;
  /** Which keys a phone shows. */
  mode?: 'text' | 'url' | 'email' | 'numeric' | 'decimal' | 'search';
  /** 'username', 'current-password', 'new-password', 'email', 'one-time-code' */
  auto?: HTMLInputAutoCompleteAttribute;
  /** Something small inside the field, at the end. */
  end?: ReactNode;
  disabled?: boolean;
  autoFocus?: boolean;
  /** For a search: Enter doesn't wait for a pause. */
  onEnter?: (words: string) => void;
}

/** Enter, pressed once. Not the one that only ends an accent or a word that is still being put together. */
export const enters = (e: KeyboardEvent) => e.key === 'Enter' && !e.repeat && !e.nativeEvent.isComposing;

export function Field({ label, value, onChange, hint, help, error, options, type = 'text', mode, auto = 'off', end, disabled, autoFocus, onEnter }: FieldProps) {
  const id = useId(), told = { 'aria-invalid': !!error || undefined, 'aria-describedby': error || help ? `${id}-t` : undefined };
  return (
    <div className={`field ${error ? 'wrong' : ''}`}>
      <label htmlFor={id}>{label}</label>
      <span className="box">
        {options ? (
          <>
            <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} {...told}>{options.map(([k, text]) => <option key={k} value={k}>{text}</option>)}</select>
            <Icon name="updown" />
          </>
        ) : (
          <input id={id} type={type} value={value} placeholder={hint} inputMode={mode} autoComplete={auto} autoCapitalize="off" spellCheck={false} disabled={disabled} data-first={autoFocus || undefined} autoFocus={autoFocus} onChange={(e) => onChange(e.target.value)} onKeyDown={onEnter && ((e) => { if (enters(e)) { e.preventDefault(); onEnter(value.trim()); } })} {...told} />
        )}
        {end}
      </span>
      {error ? <p className="err" id={`${id}-t`} role="alert"><Icon name="warn" /><span>{error}</span></p> : help && <p className="help" id={`${id}-t`}>{help}</p>}
    </div>
  );
}

/** On or off, at once. label is read out: the words next to it are for the eye. */
export const Toggle = ({ on, onChange, label, disabled }: { on: boolean; onChange: (on: boolean) => void; label: string; disabled?: boolean }) => (
  <button type="button" className="toggle" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)}><i /></button>
);

/** Two to five choices of one kind, side by side. */
export const Seg = <T extends string>({ label, items, value, onChange }: { label: string; items: [value: T, text: string][]; value: T; onChange: (value: T) => void }) => (
  <div className="seg" role="group" aria-label={label}>
    {items.map(([k, text]) => <button key={k} type="button" aria-pressed={k === value} onClick={() => onChange(k)}>{text}</button>)}
  </div>
);
