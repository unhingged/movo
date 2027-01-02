import * as WebBrowser from 'expo-web-browser';
import { useRouter } from 'expo-router';
import { ActivityIndicator, View } from 'react-native';
import { host } from '@/api/indexers';
import type { SiteView, TestFix, TestStep } from '@/api/types';
import { Button, Field, Note, Pick } from '@/kit';
import { Icon, SIZE, T, useColours } from '@/look';
import { Steps, type Step } from '@/phone/parts/Steps';
import { digits, origin, type Test, type Typed } from './form';
import { choicesOf, clues, fine, mains, nameOf, short, valueOf, wordsOf } from './words';

interface SignInProps {
  site: SiteView; typed: Typed; set: (more: Partial<Typed>) => void; test: Test;
  /** The site asks for six digits too. */
  code: boolean; askCode: () => void; onFix: (fix: TestFix) => void;
  /** It is there already: what is saved stays when a field is left empty. */
  saved?: boolean; values?: Record<string, string> | null;
  /** Only the six digits are missing. */
  renew?: boolean;
  go: () => void;
}

/** Closes the sheet and opens a page under it. */
export function useLeave() { const router = useRouter(); return (to: Parameters<typeof router.push>[0]) => { router.back(); router.push(to); }; }

/** How somebody lets movo in at a site, as a numbered list. */
export function SignIn(p: SignInProps) {
  const { site: s, typed: f, set, test: t, saved, renew, go } = p, all = fine(p), leave = useLeave(), only = `movo keeps it on your server and sends it only to ${host(s.address)}.`, ncore = s.id === 'ncore', steps: Step[] = [];
  const open = <Button icon="open" onPress={() => void WebBrowser.openBrowserAsync(origin(s.address))}>{`Open ${s.name}`}</Button>;
  const said = clues(s).length > 0 && <View style={{ gap: 4 }}><T kind="smallStrong">The list says</T>{clues(s).map((x) => <T key={x.id} kind="small" tone="label2">{short(x.text ?? '')}</T>)}</View>;
  const more = mains(s).map((x) => {
    const secret = x.kind === 'secret', value = valueOf(x, p), change = (v: string) => set({ fields: { ...f.fields, [x.id]: v } });
    if (x.kind === 'choice') return <View key={x.id} style={{ marginBottom: 18 }}><T kind="strong" style={{ marginBottom: 7 }}>{nameOf(x)}</T><Pick wide label={nameOf(x)} value={value} items={choicesOf(x)} onChange={change} /></View>;
    return <Field key={x.id} label={nameOf(x)} value={value} onChange={change} secret={secret} hint={saved && secret ? 'Saved. Type a new one to replace it' : undefined} help={wordsOf(x)[1] || undefined} error={t.bad(x.id)} />;
  });

  if (s.way === 'cookie') return (
    <Note tone="need" title="That takes a computer" actions={<Button icon="mac" onPress={() => leave('/browser')}>Open movo on a computer</Button>}>{`${s.name} only lets movo in with a cookie, and a phone's browser doesn't show cookies.`}</Note>
  );
  if (s.way === 'key') steps.push(
    { title: `Find your key at ${s.name}`, text: "A key is a long code that tells the site it's you. It is on your profile page there, often called API key.", inside: <>{open}{said}</> },
    { title: 'Paste it here', text: only, done: f.key.length > 7 && !t.bad('key') && all, inside: <><Field label="API key" value={f.key} onChange={(key) => set({ key })} hint={saved ? 'Saved. Paste a new one to replace it' : 'Paste it here'} error={t.bad('key')} go="go" onGo={go} /><Fix at="key" {...p} />{more}</> },
  );
  if (s.way === 'nothing' && more.length > 0) steps.push({ title: 'Fill in what it asks for', text: `movo sends it only to ${host(s.address)}.`, done: all, inside: more });
  if (s.way === 'login') {
    const code: Step = {
      title: 'Give it the code', done: digits(f.code).length === 6 && !t.bad('code'),
      text: `The six digits you type there for two-step sign-in.${renew ? '' : ' A code works only once, so movo keeps the session the site gives it, and never the code. When that session ends, movo asks you for a new one.'}`,
      inside: <><Field label="Code" value={f.code} onChange={(c) => set({ code: c })} hint="Six digits" auto="code" error={t.bad('code')} help={t.fail?.ask ? t.about('code') : undefined} go="go" onGo={go} /><Fix at="code" {...p} /></>,
    };
    if (renew) steps.push(code);
    else steps.push(
      { title: `Check that you can sign in at ${s.name}`, text: `movo uses the same name and password.${s.access === 'members' && !saved && !ncore ? ' No account yet? This one takes new members by invitation.' : ''}`, inside: <>{open}{said}</> },
      {
        title: 'Type them here', text: `movo keeps them on your server and sends them only to ${host(s.address)}.`, done: !!f.user && !!f.password && !t.bad('password') && !t.bad('user') && !t.fail?.stopped && all,
        inside: <>
          <Field label="Name there" value={f.user} onChange={(user) => set({ user })} help={ncore ? 'On the site it says "Felhasználónév".' : undefined} error={t.bad('user')} />
          <Field label="Password there" secret value={f.password} onChange={(password) => set({ password })} help={ncore ? 'On the site it says "Jelszó".' : undefined} hint={saved ? 'Saved. Type a new one to replace it' : undefined} error={t.bad('password')} go="go" onGo={go} />
          <Fix at="password" {...p} />{more}
        </>,
      },
      p.code ? code : { title: 'Do you type a code there too?', text: 'Only if you switched two-step sign-in on. Then movo needs the six digits as well.', inside: <Button onPress={p.askCode}>Yes, it asks for a code</Button> },
    );
  }
  return (
    <>
      {s.checks && <Note title={`${s.name} may want to see a real browser`}>It checks its visitors to keep programs out, and movo is a program. It may let movo in all the same, so just try. If it doesn't, there are two more ways in a computer's browser.</Note>}
      {steps.length > 0 ? <Steps steps={steps} /> : <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 18 }}>Open to everyone, so there is nothing to fill in.</T>}
    </>
  );
}

/** What mends it, as a button. A cookie needs a computer, so that one leads to the page that says so. */
function FixButton({ fix, onFix }: { fix: TestFix; onFix: (fix: TestFix) => void }) {
  const leave = useLeave();
  if (fix.kind === 'cookie' || fix.kind === 'account') return <Button icon="mac" onPress={() => leave('/browser')}>{fix.kind === 'cookie' ? 'Use a cookie, on a computer' : 'Do it on a computer'}</Button>;
  return <Button icon="wand" onPress={() => onFix(fix)}>{fix.label}</Button>;
}
export const Fix = ({ at, test: t, onFix }: { at: string; test: Test; onFix: (fix: TestFix) => void }) => (t.fail?.at === at && t.fail.fix && !!t.about(at) ? <View style={{ marginTop: -8, marginBottom: 18 }}><FixButton fix={t.fail.fix} onFix={onFix} /></View> : null);

/** What went wrong and belongs to no field. */
export const Failed = ({ of: { fail }, onFix }: { of: Test; onFix: (fix: TestFix) => void }) => (fail && !fail.at ? <Note tone={fail.tone} title={fail.title} actions={fail.fix ? <FixButton fix={fail.fix} onFix={onFix} /> : undefined}>{fail.text || undefined}</Note> : null);

/** What a test does. The steps after one that failed never happened, so they go. What belongs to a field is said there in full, and in short here, because the field may be out of sight. */
export function Doing({ of: { steps, fail }, plain }: { of: { steps: TestStep[]; fail: { at?: string | null; title?: string; ask?: boolean } | null }; /** It stands in a card already */ plain?: boolean }) {
  const c = useColours(), shown = steps.filter((s) => !fail || s.state !== 'wait'), why = fail?.at && !fail.ask ? fail.title : undefined;
  if (!shown.length) return null;
  return (
    <View accessibilityLiveRegion="polite" style={plain ? { gap: 14 } : { borderRadius: SIZE.card, backgroundColor: c.card, padding: 16, gap: 14, marginBottom: 20 }}>
      {shown.map((s) => (
        <View key={s.title} accessible accessibilityLabel={`${s.title}. ${s.state === 'ok' ? s.text ?? 'Done' : s.state === 'bad' ? why ?? 'Failed' : s.state === 'run' ? 'Doing it now' : 'Later'}`} style={{ flexDirection: 'row', gap: 12, opacity: s.state === 'wait' ? 0.5 : 1 }}>
          <View style={{ width: 22, height: 22, alignItems: 'center', justifyContent: 'center' }}>{s.state === 'run' ? <ActivityIndicator size="small" color={c.label2} /> : <Icon name={s.state === 'ok' ? 'check' : s.state === 'bad' ? 'close' : 'circle'} size={17} bold={2.8} tone={s.state === 'ok' ? 'ready' : s.state === 'bad' ? 'fail' : 'label3'} />}</View>
          <View style={{ flex: 1 }}><T style={{ fontWeight: '500' }}>{s.title}</T>{s.state === 'ok' && !!s.text && <T kind="small" tone="label2">{s.text}</T>}{s.state === 'bad' && !!why && <T kind="small" tone="fail">{why}</T>}</View>
        </View>
      ))}
    </View>
  );
}
