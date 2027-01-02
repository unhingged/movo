import { given } from '@/api/lent';

/**
 * Only while building, and only when a test started the app: what the player is at, in the log of the code server. So a walk through all keys can be held against the drawing's.
 * No names and no addresses.
 */
let last = '', focus = '-';
const on = __DEV__ && !!given('open');
export const trace = (s: string) => { if (on && s !== last) { last = s; console.log('movo_couch', s, '->', focus); } };
export const traceFocus = (label: string) => { if (!on || focus === label) return; focus = label; console.log('movo_couch', last, '->', focus); };
