import { router, type Href } from 'expo-router';
import { way } from '@/phone/way';
import { openChecks, openPage } from './go';
import { openApp, openNoSpace } from './loads';
import { openMakeRoom } from './storage';
import { openSheet, Sheet } from './stage/Sheet';
import { openRequest, Says } from './ways';

const HERE = ['/', '/requests', '/downloads', '/library'], OVER = ['/account', '/health', '/storage', '/inbox', '/checks'];
/** Where a line leads on the TV. The rules of the phone say where it leads there. What needs typing, or a page that only the phone or a browser has, gives nothing. */
export function onTv(to: Href | null): (() => void) | undefined {
  if (!to) return undefined;
  const { pathname, params = {} } = typeof to === 'string' ? { pathname: to } : (to as { pathname: string; params?: Record<string, string> }), id = params.id;
  if (HERE.includes(pathname)) return () => router.navigate(pathname as never);
  if (pathname === '/checks') return params.title ? undefined : () => openChecks(undefined, id);
  if (OVER.includes(pathname)) return () => router.push(pathname as never);
  if (pathname === '/request/[id]' && id) return () => openRequest(id);
  if (pathname === '/title/[id]' && id) return () => openPage(id);
  if (pathname === '/sheet/connection') return params.what === 'app' && id ? () => openApp(id) : params.what === 'space' && id ? () => openNoSpace(id) : params.what === 'room' ? openMakeRoom : undefined;
  return undefined;
}
/** The same for a link that the server wrote. */
export const linked = (link: string | null | undefined) => onTv(way(link));

/** Something that can't be put right with a remote: what it is, and where that is done. */
export const openElse = (title: string, text: string) => void openSheet(() => <Sheet title={title} reads close="Done"><Says>{text}</Says><Says>That is put right on the phone or in a browser.</Says></Sheet>);
