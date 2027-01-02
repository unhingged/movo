import type { Href } from 'expo-router';

/** Where a link of the web app leads on the phone. The server writes links as the browser has them. What is only there leads to the page that says so. */
export function way(link: string | null | undefined): Href | null {
  if (!link || !link.startsWith('/')) return null;
  const [path = '', query = ''] = link.split('?'), [a, b] = path.split('/').filter(Boolean).map(decodeURIComponent), q = new URLSearchParams(query);
  switch (a) {
    case undefined: case 'discover': case 'overview': return '/';
    case 'requests': case 'mine': return b ? { pathname: '/request/[id]', params: { id: b } } : '/requests';
    case 'title': return b ? { pathname: '/title/[id]', params: { id: b } } : '/';
    case 'checks': return { pathname: '/checks', params: Object.fromEntries([...q].filter(([k]) => k === 'id' || k === 'title')) };
    case 'indexers': return b ? { pathname: '/indexers/[id]', params: { id: b } } : '/indexers';
    case 'people': return b ? { pathname: '/people/[id]', params: { id: b } } : '/people';
    case 'downloads': return '/downloads';
    case 'library': return '/library';
    case 'account': return '/account';
    case 'health': return '/health';
    case 'notes': case 'inbox': return '/inbox';
    case 'settings': return b === 'subtitles' ? '/subtitles' : '/browser';
    default: return '/browser';
  }
}
