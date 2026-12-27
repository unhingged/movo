import { Fragment } from 'react';
import { Outlet, useLocation } from 'react-router';
import { RouteContext, Shell } from '../kit/Shell';
import type { SliceRoute } from '../slice';
import { nav as real } from '../slices';
import { nora } from './Kit';
import './kit-page.css';

/* The frame with made-up pages, only in the dev server: /kit shows every shared piece, /kit/motion how they move. */
const nav = real.map((n) => ({ ...n, path: (n.path === '/' ? '/kit' : `/kit${n.path}`) as '/kit', badge: undefined }));

export default function Dev() {
  const path = useLocation().pathname.replace(/\/$/, ''), title = path.startsWith('/kit/title/');
  const route: SliceRoute = { path: title ? '/kit/title/:id' : (path as '/kit'), element: () => import('./Kit'), ...((title || path === '/kit/motion') && { parent: '/kit/discover' }) };
  return <RouteContext value={route}><Shell nav={nav} person={nora}><Fragment key={path}><Outlet /></Fragment></Shell></RouteContext>;
}
