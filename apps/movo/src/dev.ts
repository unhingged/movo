import { router } from 'expo-router';
import { useEffect } from 'react';
import { given } from './api/lent';

let done = false;
/** Only while building: a test starts the app and says which screen it begins with, because a simulator asks before it opens a link (src/api/lent.ts). */
export function useBeginAt() {
  useEffect(() => {
    if (!__DEV__ || done) return;
    const at = given('open');
    if (!at || at === '/') { done = true; return; }
    // Done only once it went there: on a busy computer the pages can be taken away and put back before that
    const t = setTimeout(() => { done = true; router.navigate(at as '/'); }, 600);
    return () => clearTimeout(t);
  }, []);
}
