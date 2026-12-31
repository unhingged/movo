import { createContext, Fragment, useContext, useEffect, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router';
import type { PersonView } from '../api/types';
import type { SliceNav, SliceRoute } from '../slice';
import { Brand } from './Brand';
import { Group, Row } from './controls';
import { Go } from './Go';
import { LightContext, type Lit } from './light';
import { Face, Icon, Tag } from './pieces';
import { Sheet } from './Sheet';
import { hasSlot, Slot } from './Slot';

export const RouteContext = createContext<SliceRoute | undefined>(undefined);

/** The frame around every page: a sidebar, or a tab bar when the window is narrow. A bare page gets the whole window. */
export function Shell({ bare, nav = [], person, children }: { bare?: boolean; nav?: SliceNav[]; person?: PersonView | null; children: ReactNode }) {
  const [lit, setLit] = useState<Lit | null>(null), path = useLocation().pathname, route = useContext(RouteContext);
  return (
    <LightContext value={setLit}>
      <div className="page" data-k={path.split('/')[1] || 'home'} data-path={path} data-at={route?.path} data-deep={route?.parent && ''} data-lit={lit?.id} style={lit?.style}>
        <i className="light" key={lit?.id} aria-hidden="true" />
        {bare || !person ? <div className="bare" data-scroll>{children}</div> : <div className="web-shell"><Side nav={nav} person={person} />{children}</div>}
      </div>
    </LightContext>
  );
}

const none = () => 0;

function Side({ nav, person }: { nav: SliceNav[]; person: PersonView }) {
  const [open, setOpen] = useState<'more' | 'account'>(), route = useContext(RouteContext), { search, pathname } = useLocation(), here = route?.under?.(new URLSearchParams(search)) ?? route?.parent ?? route?.path, close = () => setOpen(undefined);
  const mine = nav.filter((n) => !n.roles || n.roles.includes(person.role)), rest = mine.filter((n) => n.group), groups = [...new Set(rest.map((n) => n.group))];
  useShortcut(mine.find((n) => n.key));
  // A row in one of the sheets may lead to another page
  useEffect(close, [pathname]);
  return (
    <nav className="side" aria-label="movo">
      <Brand />
      {mine.filter((n) => !n.group).map((n) => <Entry key={n.path} of={n} here={here === n.path} />)}
      {groups.map((g) => <Fragment key={g}><h2>{g}</h2>{rest.filter((n) => n.group === g).map((n) => <Entry key={n.path} of={n} here={here === n.path} />)}</Fragment>)}
      {rest.length ? <More key={person.role} items={rest} here={here} onClick={() => setOpen('more')} /> : <Account className="more" onClick={() => setOpen('account')}><Icon name="person" /><span>Account</span></Account>}
      <div className="me"><Account onClick={() => setOpen('account')}><Face of={person} /><span>{person.name}</span></Account></div>
      {open === 'more' && (
        <Sheet title="More" cancel="Close" onClose={close}>
          <Group>{rest.map((n) => <MoreRow key={n.path} of={n} onClick={close} />)}</Group>
          <Group><Row img={<Face of={person} />} title={person.name} sub="Account" {...(hasSlot('account') ? { onClick: () => setOpen('account') } : { to: '/account', onClick: close })} /></Group>
        </Sheet>
      )}
      {open === 'account' && <Slot name="account" onClose={close} />}
    </nav>
  );
}

/** The key of an entry, and Ctrl or Cmd plus K. Not while somebody types, and not under a sheet. */
function useShortcut(to?: SliceNav) {
  const go = useNavigate();
  useEffect(() => {
    if (!to) return;
    const press = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).matches('input, textarea, select, [contenteditable]'), with_ = e.metaKey || e.ctrlKey;
      if (e.defaultPrevented || document.querySelector('[aria-modal]') || !(e.key === to.key ? !typing && !with_ : e.key.toLowerCase() === 'k' && with_ && !e.shiftKey && !e.altKey)) return;
      e.preventDefault();
      void go(to.path, { state: { typing: true } });
    };
    window.addEventListener('keydown', press);
    return () => window.removeEventListener('keydown', press);
  }, [to?.path, to?.key, go]);
}

/** Account is a sheet over the page, which the People slice gives as the slot "account" with { onClose }. */
const Account = ({ className, onClick, children }: { className?: string; onClick: () => void; children: ReactNode }) => (hasSlot('account') ? <button type="button" className={className} onClick={onClick}>{children}</button> : <Go className={className} to="/account">{children}</Go>);

const Waits = ({ n }: { n: number }) => (n ? <em aria-label={`${n} waiting`}>{n}</em> : null);

function Entry({ of: { path, label, icon, group, badge = none, key }, here }: { of: SliceNav; here: boolean }) {
  const n = badge();
  return <Go to={path} className={group ? 'in-more' : ''} aria-current={here ? 'page' : undefined} aria-keyshortcuts={key && `${key} Control+K Meta+K`}><Icon name={icon} /><span>{label}</span>{key && <kbd className="keycap" aria-hidden="true">{key}</kbd>}<Waits n={n} /></Go>;
}

function More({ items, here, onClick }: { items: SliceNav[]; here?: string; onClick: () => void }) {
  // One role always has the same entries, so these hooks run in the same order every time
  const n = items.reduce((sum, { badge = none }) => sum + badge(), 0);
  return <button type="button" className="more" aria-haspopup="dialog" aria-current={items.some((i) => i.path === here) ? 'page' : undefined} onClick={onClick}><Icon name="more" /><span>More</span><Waits n={n} /></button>;
}

function MoreRow({ of: { path, label, icon, badge = none }, onClick }: { of: SliceNav; onClick: () => void }) {
  const n = badge();
  return <Row icon={icon} title={label} to={path} onClick={onClick} trail={n ? <Tag tone="need">{n} to look at</Tag> : undefined} />;
}
