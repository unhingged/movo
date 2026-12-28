import { useContext, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react';
import { useLocation, useNavigate, useNavigationType } from 'react-router';
import { problem } from '../api/client';
import { RouteContext } from './Shell';
import { Button } from './controls';
import { useLight } from './light';
import { Empty } from './pieces';

/** What useQuery gives back. */
export interface Loaded<T> {
  data: T | undefined;
  error: unknown;
  refetch: () => unknown;
}

/** Shows what came, waits quietly for it, or says what went wrong and offers to try again. */
export function Load<T>({ of: q, children }: { of: Loaded<T>; children: (data: T) => ReactNode }) {
  if (q.data !== undefined) return <>{children(q.data)}</>;
  if (q.error) return <Empty icon="warn" title="This didn't load" action={<Button icon="refresh" onClick={() => void q.refetch()}>Try again</Button>}>{q.error instanceof Error ? q.error.message : problem(q.error)}</Empty>;
  return <Waiting />;
}

export const Waiting = () => <div className="loading" role="status"><i className="spin" /><span>Loading</span></div>;

export function useTitle(title: string) {
  useEffect(() => { document.title = title ? `${title}, movo` : 'movo'; }, [title]);
}

/* Where a page was left: down the page, and along each row that scrolls sideways */
const places = new Map<string, { top: number; rows: number[] }>(), rows = (e: Element) => [...e.querySelectorAll('[data-shelf], .me-shelf')];

interface PageProps {
  title: string;
  /** Buttons at the top right. */
  tools?: ReactNode;
  /** The page has its own large heading (an h1) next to its artwork. The title only shows in the bar once that is out of sight. */
  art?: boolean;
  /** Uses the whole width: for posters and tables. */
  wide?: boolean;
  /** The title whose poster lights the room, and how much: 'dune' or ['dune', 1]. */
  light?: string | [id: string, much: number] | null;
  /** On by itself for a page with a parent. */
  back?: boolean;
  children: ReactNode;
}

export function Page({ title, tools, art, wide, light, back, children }: PageProps) {
  const main = useRef<HTMLElement>(null), at = useLocation(), how = useNavigationType(), navigate = useNavigate(), route = useContext(RouteContext);
  useTitle(title);
  const [lit, much] = Array.isArray(light) ? light : [light];
  useLight(lit, much);

  // Going back returns to the same place on the page, going on starts at the top. What a page writes into its own address on the way moves nothing
  const now = useRef(at.key), drawn = useRef(false);
  now.current = at.key;
  useLayoutEffect(() => {
    const e = main.current!, keep = () => places.set(now.current, { top: e.scrollTop, rows: rows(e).map((x) => x.scrollLeft) });
    // Scrolling in a row inside only gets here on the way down
    e.addEventListener('scroll', keep, { passive: true, capture: true });
    return () => e.removeEventListener('scroll', keep, { capture: true });
    // The app draws a new Page for every path
  }, []);
  useLayoutEffect(() => {
    const e = main.current!, was = places.get(at.key);
    if (drawn.current && how === 'REPLACE') { places.set(at.key, { top: e.scrollTop, rows: rows(e).map((x) => x.scrollLeft) }); return; }
    drawn.current = true;
    if (how === 'PUSH') e.scrollTop = 0;
    if (how === 'POP' && was) { e.scrollTop = was.top; rows(e).forEach((x, i) => { x.scrollLeft = was.rows[i] ?? 0; }); }
    // A screen reader follows to the new page, unless the page has put the cursor somewhere itself
    if (at.key !== 'default' && !e.contains(document.activeElement)) e.focus({ preventScroll: true });
  }, [at.key]);

  return (
    <main ref={main} data-scroll tabIndex={-1} aria-label={title}>
      <header className={`topbar ${art ? 'art' : ''}`}>
        {(back ?? !!route?.parent) && <Button round icon="back" label="Back" back onClick={() => (at.key === 'default' ? void navigate(route?.parent ?? '/') : void navigate(-1))} />}
        {art ? <b className="inline" aria-hidden="true">{title}</b> : <h1>{title}</h1>}
        <div className="tools">{tools}</div>
      </header>
      <div className={`content ${wide ? 'wide' : ''}`}>{children}</div>
    </main>
  );
}
