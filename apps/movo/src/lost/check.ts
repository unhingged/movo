import { router } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { AddressProblem, read } from '../api/address';
import { proof } from '../api/client';
import { DEVICE } from '../api/device';
import { isMovo } from '../api/door';
import { moveTo, goTo } from '../api/move';
import { knock } from '../api/reach';
import { session } from '../api/session';
import { haptic } from '../look';
import { sheetGone } from './go';
import { place } from './words';

/** One line of the check. is: '' not yet, 'now' at this moment */
export interface Checked { title: string; sub?: string; is: '' | 'now' | 'yes' | 'no' }
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
/** So long each step is seen, although movo is faster: this is the moment when somebody decides whether to trust an address. */
const SEEN = 600;

/** Another address for this home (own), or the address of another movo. Step by step: something answers, it is movo, it is the same one. */
export function useCheck(own: boolean, home: string, close: () => void) {
  const [text, setText] = useState(''), [error, setError] = useState<string>(), [steps, setSteps] = useState<Checked[] | null>(null), [end, setEnd] = useState<'same' | 'other' | 'enter' | null>(null), base = useRef(''), run = useRef(0);
  useEffect(() => () => { run.current++; }, []);
  const back = (why?: string) => { run.current++; setSteps(null); setEnd(null); setError(why); };
  const go = async () => {
    if (steps || !text.trim()) return;
    const mine = ++run.current, on = () => mine === run.current;
    let to: string;
    try { to = read(text).base; } catch (e) { haptic.wrong(); setError(e instanceof AddressProblem ? e.message.replace('read your password', 'read your sign-in') : "This doesn't look like an address. It looks like home.example or 192.168.1.20."); return; }
    const at = place(to), key = session().key, list = (n: number, last: Partial<Checked> = {}) => [`Something answers at ${at}`, 'It is movo', ...(own ? [`It is ${home}`] : [])].map((title, i): Checked => ({ title, is: i < n ? 'yes' : i === n ? 'now' : '', ...(own && i === 2 ? last : {}) }));
    base.current = to; setError(undefined); setSteps(list(0));
    const [me] = await Promise.all([isMovo(to), wait(SEEN)]);
    if (!on()) return;
    if (!me) { haptic.wrong(); back(`No answer from ${at}.`); return; }
    if (!me.setupDone) { haptic.wrong(); back('movo is there, but nobody has set it up yet. Do that first, in a browser at this address.'); return; }
    setSteps(list(1)); await wait(SEEN); if (!on()) return;
    setSteps(list(2));
    if (!own) { haptic.done(); setEnd('enter'); return; }
    const [is] = await Promise.all([key ? proof(to, key).catch(() => null) : 'none' as const, wait(SEEN)]);
    if (!on()) return;
    if (is === null) { haptic.wrong(); back(`No answer from ${at}.`); return; }
    if (is === 'passed') { haptic.wrong(); setSteps(list(2, { is: 'no', title: `It can't show that it is ${home}`, sub: 'movo was reached there by another address than this one. Whoever runs movo can save this address on the Server page.' })); setEnd('other'); return; }
    if (is !== 'yes') { haptic.wrong(); setSteps(list(2, is === 'no' ? { is: 'no', title: 'It is another movo', sub: `It doesn't have the key of ${home}, so your sign-in stays here.` } : { is: 'no', title: `It can't show yet that it is ${home}`, sub: `This ${home} had no key of its own when you were there last, so your sign-in stays here. You can sign in there once more.` })); setEnd('other'); return; }
    haptic.done(); setSteps(list(3, { sub: `It has the key that only ${home} has. Now your sign-in goes there.` })); setEnd('same');
    await wait(1100); if (!on()) return;
    close(); await sheetGone();
    await moveTo(to);
    void knock();
  };
  return { text, error, steps, end, type: (t: string) => { setText(t); setError(undefined); }, go: () => void go(), again: () => { setText(''); back(); }, /** To the door of that movo */ enter: () => { const to = base.current; close(); void sheetGone().then(() => goTo(to)).then(() => wait(80)).then(() => router.push(DEVICE.tv ? '/pair?at=code' : '/door/sign-in?kind=sign')); } };
}
