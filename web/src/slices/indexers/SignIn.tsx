import { useState } from 'react';
import type { IndexerDraft, SiteView, TestFix } from '../../api/types';
import { Button, Field, Guide, Icon, list, many, Note, Seg, type GuideStep } from '../../kit';
import { host } from './api';
import { asksMore, fine, Mains, More, Said, told } from './More';
import { At, Fix, type Test, type Typed } from './Steps';

/** Not the way the site has by itself: a cookie in place of a password, or a program that opens the site. */
export type By = '' | 'cookie' | 'helper';

export const digits = (s: string) => s.replace(/\D/g, '');

/** An address somebody typed, or null. */
export function read(s: string): URL | null {
  let t = s.trim();
  if (!t || /\s/.test(t)) return null;
  if (!/^https?:\/\//i.test(t)) t = (/^(localhost|[\d.]+)(:|\/|$)/.test(t) ? 'http://' : 'https://') + t;
  try { return new URL(t); } catch { return null; }
}

/** The names in a pasted cookie. movo shows only those, never the values. */
export const crumbs = (s: string) => {
  const all = s.trim().replace(/^cookie:\s*/i, '').split(/;\s*/).filter(Boolean).map((x) => x.split('='));
  return all.length && all.every((x) => x.length > 1 && x[0] && x[1]) ? all.map((x) => x[0]!) : null;
};

export interface SignInProps {
  site: SiteView;
  typed: Typed;
  set: (more: Partial<Typed>) => void;
  test: Test;
  by: By;
  setBy: (by: By) => void;
  /** The site asks for six digits too. */
  code: boolean;
  askCode: () => void;
  onFix: (fix: TestFix) => void;
  /** It is there already: what is saved stays when a field is left empty. */
  saved?: boolean;
  /** What is saved for the fields only this site has, without the secret ones. */
  values?: Record<string, string> | null;
  /** Only the six digits are missing. */
  renew?: boolean;
  /** The address the list says, while another one can still be chosen. */
  usual?: string;
  /** "More for this site" is open. Kept by the sheet, so that it stays open while a test runs. */
  more: boolean;
  setMore: (open: boolean) => void;
  /** movo looked at the site just now and was turned away, so trying once more is no way in. */
  turned?: boolean;
}

export const wayOf = (s: SiteView, by: By) => (by === 'cookie' ? 'cookie' : s.way);
/** The password was refused too often. Nothing more is sent before somebody says that it works. */
const locked = (t: Test) => !!t.fail?.stopped;

export function filled({ site: s, typed: f, test, by, code, renew, saved, values }: Pick<SignInProps, 'site' | 'typed' | 'test' | 'by' | 'code' | 'renew' | 'saved' | 'values'>): boolean {
  const way = wayOf(s, by);
  if (s.checks && by === 'helper' && !read(f.helper)) return false;
  if (!renew && !told({ site: s, typed: f, saved, values })) return false;
  if (way === 'nothing') return true;
  if (way === 'key') return !!f.key.trim();
  if (way === 'cookie') return !!crumbs(f.cookie);
  // A site that wants a code may mean that the password is wrong, so another password can be tried without one
  const sent = test.fail?.sent, other = !!sent && !digits(sent.code) && !digits(f.code) && (f.user !== sent.user || f.password !== sent.password);
  return !locked(test) && (renew ? digits(f.code).length === 6 : !!f.user.trim() && !!f.password && (!code || other || digits(f.code).length === 6));
}

/** What of it goes to the server, for the way that is chosen. */
export function secrets(s: SiteView, by: By, f: Typed): Partial<IndexerDraft> {
  const way = wayOf(s, by);
  return {
    // Some sites tie a cookie to the browser it comes from
    ...(way === 'cookie' ? { cookie: f.cookie, agent: navigator.userAgent } : way === 'key' ? { key: f.key } : way === 'login' ? { user: f.user, password: f.password, code: digits(f.code) } : {}),
    ...(s.checks && by === 'helper' ? { helper: f.helper } : {}),
    ...(Object.keys(f.fields).length ? { fields: f.fields } : {}),
  };
}

type Browser = 'safari' | 'chrome' | 'firefox';
const BROWSERS: [Browser, string][] = [['safari', 'Safari'], ['chrome', 'Chrome'], ['firefox', 'Firefox']];
const TOOLS: Record<Browser, string> = {
  safari: 'The first time, choose Safari, Settings, Advanced, and turn on "Show features for web developers". Then choose Develop, Show Web Inspector, and press Network.',
  chrome: 'Choose View, Developer, Developer Tools, then press Network. On Windows, F12 opens them. Edge and Brave have the same tools.',
  firefox: 'Choose Tools, Browser Tools, Web Developer Tools, then press Network. On Windows, F12 opens them.',
};
const mine = (): Browser => (/Firefox/.test(navigator.userAgent) ? 'firefox' : /Chrom|Edg/.test(navigator.userAgent) ? 'chrome' : 'safari');

const Where = () => (
  <div className="si-where" role="img" aria-label="In the browser's tools, press the first line on the left. On the right, under Headers, is a line that starts with Cookie. Copy that one.">
    <div><b>Name</b><i className="on"><Icon name="file" />index</i><i>style.css</i><i>logo.png</i></div>
    <div><b>Headers</b><i>Host: the site</i><i>User-Agent: your browser</i><i className="on">Cookie: session=8f2…; member=41…<em><Icon name="copy" />Copy this</em></i></div>
  </div>
);

const isNCore = (s: SiteView) => s.id === 'ncore';
const only = (s: SiteView) => `movo keeps it on this server and sends it only to ${host(s.address)}.`;

/** The numbered steps for the way a site lets movo in. */
function useGuide(p: SignInProps): GuideStep[] {
  const [browser, setBrowser] = useState(mine);
  const { site: s, typed: f, set, test: t, saved, renew } = p, way = wayOf(s, p.by), ncore = isNCore(s);
  const open: [string, string] = [`Open ${s.name}`, new URL(s.address).origin.replace('//api.', '//')], paste = saved ? 'Saved. Paste a new one to replace it' : 'Paste it here', all = fine(p);
  const steps: GuideStep[] = [];

  if (s.checks && p.by === 'helper') steps.push(
    { title: 'Run a helper program', text: 'It opens the site in a real browser on your own server and hands the page to movo. It is a separate program made by other people. You install it and keep it up to date yourself.' },
    { title: 'Type its address', done: !!read(f.helper) && !t.bad('helper'), children: <At name="helper"><Field label="Address of the helper" value={f.helper} onChange={(helper) => set({ helper })} hint="http://192.168.1.20:8191" mode="url" error={t.bad('helper')} /></At> },
  );

  if (way === 'key') steps.push(
    { title: `Find your key at ${s.name}`, text: "A key is a long code that tells the site it's you. It is on your profile page there, often called API key.", link: open, children: <Said site={s} /> },
    { title: 'Paste it here', text: only(s), done: f.key.length > 7 && !t.bad('key') && all, children: <><At name="key"><Field label="API key" value={f.key} onChange={(key) => set({ key })} hint={paste} error={t.bad('key')} /><Fix of={t} at="key" typed={f} onFix={p.onFix} /></At><Mains {...p} /></> },
  );

  if (way === 'nothing' && asksMore(s)) steps.push({ title: 'Fill in what it asks for', text: `movo sends it only to ${host(s.address)}.`, done: all, children: <Mains {...p} /> });

  if (way === 'login') {
    const code: GuideStep = {
      title: 'Give it the code',
      text: `The six digits you type there for two-step sign-in.${renew ? '' : ' A code works only once, so movo keeps the session the site gives it, and never the code. When that session ends, movo asks you for a new one.'}`,
      done: digits(f.code).length === 6 && !t.bad('code'),
      children: <At name="code"><Field label="Code" value={f.code} onChange={(c) => set({ code: c })} hint="Six digits" mode="numeric" auto="one-time-code" error={t.bad('code')} help={t.fail?.ask ? t.about('code') : undefined} /><Fix of={t} at="code" typed={f} onFix={p.onFix} /></At>,
    };
    if (renew) return [...steps, code];
    steps.push(
      { title: `Check that you can sign in at ${s.name}`, text: `movo uses the same name and password.${s.access === 'members' && !saved && !ncore && !(s.id === 'file' && s.how === 'builtIn') ? ' No account yet? This one takes new members by invitation.' : ''}`, link: open, children: <Said site={s} /> },
      {
        title: 'Type them here',
        text: `movo keeps them on this server and sends them only to ${host(s.address)}.`,
        done: !!f.user && !!f.password && !t.bad('password') && !t.bad('user') && !locked(t) && all,
        children: (
          <>
            <At name="user"><Field label="Name there" value={f.user} onChange={(user) => set({ user })} help={ncore && 'On the site it says "Felhasználónév".'} error={t.bad('user')} /></At>
            <At name="password"><Field label="Password there" type="password" auto="new-password" value={f.password} onChange={(password) => set({ password })} help={ncore && 'On the site it says "Jelszó".'} hint={saved && !ncore ? 'Saved. Type a new one to replace it' : undefined} error={t.bad('password')} /></At>
            <Mains {...p} />
          </>
        ),
      },
      p.code ? code : { title: 'Do you type a code there too?', text: 'Only if you switched two-step sign-in on. Then movo needs the six digits as well.', children: <p><Button onClick={p.askCode}>Yes, it asks for a code</Button></p> },
    );
  }

  if (way === 'cookie') {
    const names = crumbs(f.cookie), done = !!names && !t.bad('cookie'), look = s.way === 'nothing';
    steps.push(
      { title: `${look ? 'Open' : 'Sign in at'} ${s.name} in this browser`, text: look ? 'Wait until you see the site itself.' : 'If it has a "remember me" box, tick it. The cookie lasts longer then.', link: open, done, children: <Said site={s} /> },
      { title: "Open the browser's tools", text: "You need a computer for this, a phone's browser doesn't show them.", done, children: <><div className="si-seg"><Seg label="Your browser" items={BROWSERS} value={browser} onChange={setBrowser} /></div><p>{TOOLS[browser]}</p></> },
      { title: 'Copy the cookie', text: 'Reload the page. Press the first line in the list, and find the line that starts with Cookie under Headers. Copy all of it.', done, children: <Where /> },
      {
        title: 'Paste it here', text: only(s), done: done && all,
        children: <><At name="cookie"><Field label="Cookie" type="password" value={f.cookie} onChange={(cookie) => set({ cookie })} hint={paste} error={t.bad('cookie') ?? (f.cookie && !names ? "This isn't the cookie yet. It has names and values with an equals sign between them, like session=8f2." : undefined)} help={names && `Holds ${many(names.length, 'value')}: ${list(names.slice(0, 4))}.`} /></At><Mains {...p} /></>,
      },
    );
  }

  return steps;
}

/** How somebody lets movo in at this site. */
export function SignIn(p: SignInProps) {
  const { site: s, by, setBy, turned } = p, steps = useGuide(p), way = wayOf(s, by), visit: [By, string][] = [['cookie', 'Your own visit'], ['helper', 'A helper program']];
  return (
    <>
      {s.checks && (
        <>
          {turned ? <Note title={`${s.name} wants to see a real browser`}>It checks every visitor to keep programs out, and movo is a program. There are two ways to try. Neither is certain, because the site decides who it lets in.</Note>
            : <Note title={`${s.name} may want to see a real browser`}>It checks its visitors to keep programs out, and movo is a program. It may let movo in all the same, so just try. If it doesn't, there are two more ways. The site decides who it lets in.</Note>}
          <div className="co-gap"><Seg label="How to try" items={turned ? visit : [['', 'Just try'], ...visit]} value={by} onChange={setBy} /></div>
        </>
      )}
      {s.way === 'login' && way === 'cookie' && !s.checks && (
        <>
          <p className="soft co-gap">Instead of your name and password, movo borrows the sign-in from your browser.</p>
          <div className="co-fix"><Button icon="back" onClick={() => setBy('')}>Use name and password</Button></div>
        </>
      )}
      {steps.length > 0 ? <Guide steps={steps} /> : way === 'nothing' && s.how !== 'feed' ? <p className="soft co-gap">Open to everyone, so there is nothing to fill in.</p> : null}
      {!p.renew && <More {...p} />}
    </>
  );
}

/** What to know about a way in, under its steps. */
export function About({ site: s, by, setBy, test, renew }: Pick<SignInProps, 'site' | 'by' | 'setBy' | 'test' | 'renew'>) {
  const way = wayOf(s, by);
  if (way === 'cookie') return (
    <div className="si-about">
      <h3>How long does it last?</h3>
      <p>The site decides. {s.lasts ? `At ${s.name} it is usually about ${s.lasts}. ` : isNCore(s) ? '' : 'Usually a few weeks to a few months. '}When it runs out, movo tells you and asks for a new one, and searches your other indexers until then.</p>
      <p>Don't sign out there afterwards, just close the tab. Signing out ends the cookie at once.</p>
      <p>Whoever has this cookie can use your account, so movo keeps it on this server and never shows it again.</p>
    </div>
  );
  if (way !== 'login' || renew || test.fail?.fix && test.fail.at !== 'code') return null;
  return (
    <div className="si-about">
      <h3>If the site wants to see a person</h3>
      <p>Some sites show a test for people when you sign in. movo can't answer it and doesn't try. Sign in in your browser and give movo the cookie.</p>
      <div className="acts"><Button icon="cookie" onClick={() => setBy('cookie')}>Use a cookie instead</Button></div>
    </div>
  );
}
