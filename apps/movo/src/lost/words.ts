import type { Cause, Phase } from '../api/lost';

/* What movo says while it can't reach its server, as in prototype/reconnect/words.js. Only what the device can really know: never "you are at home", because no device knows that. */

export interface About {
  cause: Cause;
  phase: Phase;
  /** What this home is called */
  home: string;
  /** Its address, as people read it */
  at: string;
  /** It only works at home or through a VPN */
  near: boolean;
  noun: 'phone' | 'iPad' | 'tablet' | 'TV';
  /** Somebody who runs movo. Everybody else can only ask, and nobody is named: this stands on a device before anybody is in */
  run: boolean;
  /** movo has been starting for three minutes */
  late?: boolean;
  /** movo's own sentence about why it can't start */
  says?: string;
}
export type Main = 'try' | 'look' | 'address' | 'settings' | null;
export interface Said { title: string; text: string; /** Under it, when it is no number of seconds */ now: string | null; main: Main }

/** Without the port that every movo has unless somebody changed it. */
export const place = (base: string) => base.replace(/^https?:\/\//, '').replace(/:6686$/, '');
/** Nobody has named it, so it is movo. A sentence such as "Home doesn't answer" would say something else. */
export const homeOf = (name?: string | null) => (name && name !== 'Home' ? name : 'movo');
/** In the list of homes, where one that has no name is told apart by its address. */
export const nameOf = (h: { base: string; name?: string }) => (h.name ? homeOf(h.name) : place(h.base));
/** So that no line ends in the middle of it */
const whole = (s: string) => s.replace(/Wi-Fi/g, 'Wi\u2060-\u2060Fi');

const texts: Record<Cause, (x: About) => [title: string, text: string]> = {
  off: (x) => [`${x.home} doesn't answer`, !x.near ? `Check that this ${x.noun} has internet. If it does, ${x.run ? 'check the computer movo runs on.' : 'ask whoever runs movo.'}`
    : x.noun === 'TV' ? `${x.at} only works at home or through a VPN. ${x.run ? 'Check the computer movo runs on, and that this TV is on the same network.' : 'If this TV is on the right network, ask whoever runs movo.'}`
    : `${x.at} only works at home or through a VPN. If you use a VPN, check that it's on. At home, ${x.run ? 'check the computer movo runs on.' : 'ask whoever runs movo.'}`],
  vpn: (x) => [`${x.home} doesn't answer`, `This ${x.noun} is on the mobile network, and ${x.at} only works at home or through a VPN. Check that your VPN is on, or join the Wi-Fi at home.`],
  net: (x) => ['No network', x.noun === 'TV' ? "This TV isn't connected. Check its cable, or the Wi-Fi in its settings." : `This ${x.noun} has no Wi-Fi and no mobile network right now.`],
  moved: (x) => [`${x.at} isn't found`, x.run ? `If ${x.home} has a new address, enter it. You stay signed in.` : `If ${x.home} has a new address, whoever runs movo knows it. Enter it, and you stay signed in.`],
  down: (x) => [`movo isn't running at ${x.at}`, !x.near || x.noun === 'TV' ? `Something is there, but it isn't movo. It may be restarting. If it stays like this, ${x.run ? 'start movo there.' : 'ask whoever runs movo.'}`
    : `Something is there, but it isn't movo. If you use a VPN, check that it's on. At home, ${x.run ? 'start movo on its computer.' : 'ask whoever runs movo.'}`],
  start: (x) => (x.late ? ['This takes longer than usual', x.run ? 'movo is still starting. Its log says what it is doing.' : 'movo is still starting. Whoever runs movo can see why.'] : [`${x.home} is starting`, "movo answers, but it isn't ready yet. After an update this can take a few minutes."]),
  stuck: (x) => ["movo can't start yet", x.run && x.says ? x.says : 'movo answers, but something keeps it from starting. Whoever runs movo can see what it is.'],
  cert: (x) => ["This connection isn't safe", `The certificate of ${x.at} isn't right, so movo sends nothing there. ${x.noun === 'TV' ? '' : 'On a hotel Wi-Fi, sign in to that Wi-Fi first. '}${x.run ? 'At home, renew the certificate.' : 'If it stays like this, ask whoever runs movo.'}`],
  // Not in the drawing: it came with the key (api/who.ts). The most ordinary case is a friend's Wi-Fi, where somebody else's movo has the same number
  stranger: (x) => [`This isn't ${x.home}`, `Something else answers at ${x.at}, so your sign-in stays on this ${x.noun}. ${x.noun === 'TV' ? '' : "If you use a VPN, check that it's on. "}${x.run ? `If you set up ${x.home} anew, sign out here and sign in again.` : 'If it stays like this, ask whoever runs movo.'}`],
  block: (x) => ['Local Network is off for movo', `Without it this ${x.noun} can't reach ${x.at}. Turn it on in Settings.`],
};
const RESTS: Partial<Record<Cause, string>> = { net: 'Goes on by itself when there is a network', start: 'Opens by itself when it is ready', block: 'Goes on when you come back' };
/** What most people do next. An iPhone is asked to open its own settings, and only a new address helps against an old one. */
const MAIN: Partial<Record<Cause, Main>> = { net: 'look', moved: 'address', start: null, block: 'settings' };

/** canLook: this device kept what was here. */
export function wordsOf(x: About, canLook: boolean): Said {
  if (x.phase === 'mark') return { title: '', text: '', now: null, main: null };
  if (x.phase === 'say') return { title: `Connecting to ${x.home}`, text: x.at, now: null, main: null };
  const [title, text] = texts[x.cause](x), quiet = x.phase === 'why' && x.cause === 'off', want = x.cause in MAIN ? MAIN[x.cause]! : 'try', main = want === 'look' && !canLook ? 'try' : want;
  return { title: quiet ? 'No answer yet' : title, text: whole(text), now: x.phase === 'why' ? 'Still trying' : RESTS[x.cause] ?? null, /* It is still trying, so there is nothing to press for that */ main: main === 'try' && x.phase !== 'rest' ? null : main };
}
export const secondsSay = (n: number) => `Tries again in ${n} second${n === 1 ? '' : 's'}`;
/** In the small note while somebody uses movo: which of these it says itself, and otherwise who doesn't answer. */
export const noteOf = (x: About) => (x.cause === 'net' || x.cause === 'start' || x.cause === 'stuck' ? texts[x.cause](x)[0] : `${x.home} doesn't answer`);
export const reasonOf = (x: About) => whole(texts[x.cause](x)[1]);
/** movo answers, and the sign-in is over. A page of its own (Again.tsx). */
/** Before somebody is signed in, a home is only called what whoever runs it typed. "Nora's home" is made of a person's name (name.ts), and stays unsaid. */
export const typed = (name?: string | null) => (/['’]s home$/.test(name ?? '') ? undefined : name);
export const againSays = (home: string, noun: string) => `${home} answers, but it doesn't know this ${noun} any more. Somebody signed it out, or your password is new.`;
