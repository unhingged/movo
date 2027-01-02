import { sameKey, type Key } from './who';

/* What answered on the Wi-Fi. Without the device, so that it can be tested. */
export interface Found {
  base: string; version: string;
  /** What whoever runs it called it, or "Home" */
  name: string;
  /** Its lasting key. An older movo has none */
  key?: Key;
  /** False: nobody has set it up yet */
  ready: boolean;
}
const spelled = (base: string) => !/^https?:\/\/[\d.]+(:|$)/.test(base);
/** One movo often answers at two addresses, at its numbers and at the name that a router gives it. Its key says so. Of older ones it is only assumed, when they say the same and one of the two addresses is a name. */
export const isOne = (a: Found, b: Found) => a.base === b.base || (a.key && b.key ? sameKey(a.key, b.key) : !a.key && !b.key && a.name === b.name && a.version === b.version && spelled(a.base) !== spelled(b.base));
const COUNT = ['', '', 'Two', 'Three', 'Four', 'Five'];
export const homesAnswer = (n: number) => `${COUNT[n] ?? n} homes answer`;
