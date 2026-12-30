import { Fragment, useState } from 'react';
import { createBrowserRouter, Navigate, Outlet, RouterProvider, useLocation, useMatches, useRouteError, type RouteObject } from 'react-router';
import { ApiProblem } from './api/client';
import { useLive } from './api/live';
import { useMe } from './api/me';
import { Button, Empty, Page, useTitle, Waiting } from './kit';
import { RouteContext, Shell } from './kit/Shell';
import { hasSlot, Slot } from './kit/Slot';
import { renewing, watchForUpdates } from './renew';
import type { SliceRoute } from './slice';
import { nav, routes } from './slices';

const draw = (route: SliceRoute): RouteObject => ({
  path: route.path,
  handle: route,
  // After an update this part has another name, and the page is loaded again (renew.ts). Until then the old one stays
  lazy: async () => ({ Component: (await route.element().catch(async (e: unknown) => { await renewing(); throw e; })).default }),
});

const router = createBrowserRouter([
  {
    element: <Door />,
    errorElement: <Shell bare><Broken /></Shell>,
    hydrateFallbackElement: <Shell bare><Waiting /></Shell>,
    children: [
      {
        // A page that breaks leaves the sidebar standing
        errorElement: <Broken />,
        children: [...routes.map(draw), ...(routes.some((r) => r.path === '/') ? [] : [{ path: '/', element: <Home /> }]), { path: '*', element: <Lost /> }],
      },
    ],
  },
  ...(import.meta.env.DEV ? [{ path: '/kit', hydrateFallbackElement: <Waiting />, lazy: async () => ({ Component: (await import('./dev/Dev')).default }), children: ['', 'motion', 'title/:id', 'library', 'discover', 'requests', 'people', 'loads'].map((path) => ({ path, lazy: async () => ({ Component: (await import('./dev/pages')).pages[path]! }) })) }] : []),
]);

watchForUpdates(router);

export const App = () => <RouterProvider router={router} />;

/** Decides who sees what: setup first, then signing in, then the page. */
function Door() {
  const { data: me, error: latest, refetch, isFetching } = useMe(), at = useLocation(), route = useMatches().at(-1)?.handle as SliceRoute | undefined, path = at.pathname;
  const [settingUp, setSettingUp] = useState(false), setup = /^\/setup(\/|$)/.test(path), now = setup && (settingUp || me?.setupDone === false);
  if (now !== settingUp) setSettingUp(now);
  // What went wrong stays on screen while movo is asked again. A page shown for it may ask itself, and would vanish by that
  const [error, setError] = useState(latest);
  if (me ? error : latest && latest !== error) setError(me ? null : latest);
  useLive(!!me?.person);
  // movo runs, but can't write where it keeps everything. That page asks again by itself
  if (!me && error instanceof ApiProblem && error.code === 'data' && hasSlot('no-data')) return <Shell bare><Slot name="no-data" /></Shell>;
  if (!me) return <Shell bare>{error ? <Empty icon="wifioff" title="movo doesn't answer" action={<Button main icon="refresh" busy={isFetching} onClick={() => void refetch()}>Try again</Button>}>Check that it runs, and that this device is on the same network.</Empty> : <Waiting />}</Shell>;

  // An invite or a sign-in has to work while somebody is still setting movo up
  if (!me.setupDone && !setup && !route?.bare) return <Navigate to="/setup" replace />;
  // Whoever has just finished goes on into movo. Anybody else sees that it's already set up
  if (me.setupDone && setup && (now || path !== '/setup')) return <Navigate to={now ? '/' : '/setup'} replace />;
  if (me.setupDone && !me.person && !route?.bare && path !== '/signin') return <Navigate to={path === '/' ? '/signin' : `/signin?to=${encodeURIComponent(path + at.search)}`} replace />;
  if (me.person && path === '/signin') return <Navigate to={inside(new URLSearchParams(at.search).get('to'))} replace />;

  const allowed = !route?.roles || (me.person && route.roles.includes(me.person.role));
  return (
    <RouteContext value={route}>
      <Shell bare={route?.bare || route?.alone} nav={nav} person={me.person}>
        <Fragment key={path}>{allowed ? <Outlet /> : <NotYours />}</Fragment>
      </Shell>
    </RouteContext>
  );
}

/** Only a path in movo, so a link somebody made up can't lead to another site after signing in. */
const inside = (to: string | null) => (to && /^\/(?![/\\])/.test(to) ? to : '/');

function Home() {
  const person = useMe().data?.person, first = nav.find((n) => person && (!n.roles || n.roles.includes(person.role)));
  return first ? <Navigate to={first.path} replace /> : <Page title="movo"><Empty icon="discover" title="Nothing here yet">No part of movo is installed. {import.meta.env.DEV && 'Add one in src/slices.'}</Empty></Page>;
}

function Lost() {
  return <Page title="Not found"><Empty icon="discover" title="There is nothing here" action={<Button main to="/">Go to the start</Button>}>The address may be old, or have a letter missing.</Empty></Page>;
}

function NotYours() {
  return <Page title="Not for this account"><Empty icon="lock" title="This page is for people who run movo" action={<Button main to="/">Go to the start</Button>}>Ask the owner if you need it.</Empty></Page>;
}

function Broken() {
  const error = useRouteError();
  useTitle('Something broke');
  console.error(error);
  return <main data-scroll><Empty icon="warn" title="This page broke" action={<Button main icon="refresh" onClick={() => location.reload()}>Load it again</Button>}>Nothing you did is lost. If it goes on, tell whoever runs movo.</Empty></main>;
}
