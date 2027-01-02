import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';
import { useEffect, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, problem, queries } from '@/api/client';
import { EMPTY, host, iconOf, needsComputer, triesAgain, TROUBLE, useIndexer } from '@/api/indexers';
import type { IndexerView, TestFix } from '@/api/types';
import { Button, Empty, Field, Group, Load, Note, Row, Sheet } from '@/kit';
import { FIXED, Icon, many, T, useColours } from '@/look';
import { BLANK, digits, filled, read, secrets, useTest, type Typed } from './form';
import { Doing, Failed, Fix, SignIn, useLeave } from './SignIn';
import { useRemove } from './useRemove';

/** One indexer's way in: a new key, password, code or address, when it stopped or when somebody changes it. */
export function EditSheet({ id, now }: { id: string; now?: boolean }) {
  const { page, gone } = useIndexer(id), x = page.data?.indexer;
  if (gone) return <Sheet title="Indexer" cancel="Close"><Empty icon="indexers" title="This indexer is gone">It was removed.</Empty></Sheet>;
  if (!x) return <Sheet title="Indexer" cancel="Close"><Load of={page}>{() => null}</Load></Sheet>;
  return <Edit key={x.id} of={x} atOnce={now} />;
}

/** An address in a box of its own, so that two of them can be compared letter by letter. */
function At({ label, on, children }: { label: string; on?: boolean; children: ReactNode }) {
  const c = useColours();
  return <View accessible style={{ borderRadius: 12, borderWidth: 1.5, borderColor: on ? c.key : c.card, backgroundColor: c.card, paddingHorizontal: 13, paddingVertical: 9 }}><T kind="tiny" tone="label2">{label}</T><T selectable style={{ fontFamily: FIXED, fontSize: 15, letterSpacing: 0 }}>{children}</T></View>;
}

function Edit({ of: x, atOnce }: { of: IndexerView; atOnce?: boolean }) {
  const router = useRouter(), leave = useLeave(), drop = useRemove(x, () => { router.back(); router.dismissTo('/indexers'); }), s = x.site, t = x.trouble?.kind === 'limit' ? null : x.trouble, standard = s.how === 'newznab' || s.how === 'torznab', feed = s.how === 'feed', computer = needsComputer(x);
  // When it works the trouble is over, and what the sheet was for stays in view until it closes
  const [renew] = useState(t?.kind === 'code'), [now] = useState(!!atOnce || triesAgain(x)), move = x.trouble?.movedTo ?? null, repair = !!t?.repair;
  const [typed, setTyped] = useState<Typed>({ ...BLANK, name: x.name, address: x.address, user: x.signedInAs ?? '' }), [code, setCode] = useState(renew), [unlock, setUnlock] = useState(false), [fine, setFine] = useState(false), test = useTest(typed), set = (more: Partial<Typed>) => setTyped((f) => ({ ...f, ...more }));
  const secret = !!(typed.key || typed.password || digits(typed.code)), told = Object.keys(typed.fields).some((k) => typed.fields[k] !== (x.fields?.[k] ?? '')), other = !move && typed.address !== x.address, need = !!t && ['key', 'code', 'locked', 'signIn'].includes(t.kind) && !feed, again = feed && t?.kind === 'key';
  const sign = { site: s, typed, set, test, code, renew, saved: true, values: x.fields, askCode: () => { setCode(true); test.setFail(null); }, onFix: fix }, tests = secret || need || !!move || other || told || !!t;
  const ok = !!typed.name.trim() && !!read(typed.address) && (secret || need ? filled(sign) : !!move || other || told || typed.name !== x.name || triesAgain(x));

  async function run(more: { unlock?: boolean } = {}, f = typed) {
    const typedNow = !!(f.key || f.password || digits(f.code)), way = secrets(s, f), r = await test.run(`/indexers/${encodeURIComponent(x.id)}/test`, { ...EMPTY, name: f.name, address: move ?? (f.address !== x.address ? f.address : null), fields: told ? f.fields : null, ...(typedNow ? { ...way, user: way.password ? way.user : null } : {}), unlock, ...more });
    if (r?.problem?.field === 'code') setCode(true);
    if (r?.indexer) { setFine(true); void queries.invalidateQueries({ queryKey: ['indexers'] }); }
  }
  const mend = async () => { if ((await test.run(`/indexers/${encodeURIComponent(x.id)}/repair`, {}))?.indexer) { setFine(true); void queries.invalidateQueries({ queryKey: ['indexers'] }); } };
  const save = useMutation({ mutationFn: () => api('PATCH', `/indexers/${encodeURIComponent(x.id)}`, { name: typed.name }), onSuccess: async () => { await queries.invalidateQueries({ queryKey: ['indexers'] }); router.back(); } });
  function fix(f: TestFix) {
    if (f.kind === 'unlock') { setUnlock(true); set({ password: '' }); return test.clear(); }
    if (f.kind !== 'address' || !f.value) return;
    set({ address: f.value });
    void run({}, { ...typed, address: f.value });
  }
  // Nothing has to be typed first, so it tests at once with what is saved
  useEffect(() => { if (!now) return; const wait = setTimeout(() => void run(), 0); return () => clearTimeout(wait); }, []);

  const press = () => { if (!ok || test.busy) return; if (tests) void run(); else save.mutate(); };
  const main = fine || computer && !move ? {} : repair && !move ? { ok: test.busy ? 'Looking' : 'Look for a repair', onOk: () => void mend(), busy: test.busy } : !ok && !need && !again && !test.busy ? {} : { ok: test.busy ? 'Testing' : move && !secret ? 'Test and use it' : tests ? 'Test and save' : 'Save', onOk: press, busy: test.busy || save.isPending, off: !ok };
  const about = t && <Note tone={TROUBLE[t.kind].tone} title={t.title}>{t.text}</Note>;

  return (
    <Sheet title={x.name} cancel={main.ok ? 'Cancel' : 'Done'} {...main}>
      {test.busy ? <><Group><Row icon={iconOf(s)} title={x.name} sub={host(move ?? typed.address)} /></Group><Doing of={test} /></> : fine ? (
        <><Note tone="ready" title={`${x.name} works`}>{s.notReady ? "movo is signed in there. It can't search there yet." : feed ? 'movo reads it again from now on.' : 'movo asks it again from now on.'}</Note><Doing of={test} /></>
      ) : move ? (
        <>
          {about}
          <View style={{ gap: 10, marginBottom: 16 }}><At label="Until now">{host(x.address)}</At><View style={{ alignSelf: 'center', transform: [{ rotate: '90deg' }] }}><Icon name="next" size={18} tone="label3" /></View><At label="New" on>{host(move)}</At></View>
          <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{`${/^The list/.test(t?.text ?? '') ? 'The new address comes from the list of sites, which other people keep.' : `${x.name} itself sent movo there.`} ${s.way === 'nothing' ? 'movo tests it first.' : "movo hasn't sent your sign-in there yet. movo tests it first, with the sign-in it already has. If you aren't sure, look at the site yourself before you do this."}`}</T>
          <Button icon="open" style={{ alignSelf: 'flex-start', marginBottom: 16 }} onPress={() => void WebBrowser.openBrowserAsync(move)}>Open the new address</Button>
          <Doing of={test} /><Failed of={test} onFix={fix} />
        </>
      ) : repair ? (
        <>
          {about}
          <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{`A repair comes with the list of sites, not with a new version of movo.${s.alike > 0 ? ` ${many(s.alike, 'other site')} in the list ${s.alike === 1 ? 'runs' : 'run'} the same program, so one repair mends them all.` : ''}`}</T>
          <Doing of={test} /><Failed of={test} onFix={fix} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 14 }}><Button icon="send" onPress={() => leave({ pathname: '/sheet/connection', params: { what: 'report', id: x.id } })}>Report it</Button><Button danger icon="trash" busy={drop.busy} onPress={drop.press}>Remove</Button></View>
        </>
      ) : computer ? (
        <>{about}<Note title="That takes a computer" actions={<Button icon="mac" onPress={() => leave('/browser')}>Open movo on a computer</Button>}>{`movo gets in at ${x.name} with a cookie, and a phone's browser doesn't show cookies.`}</Note></>
      ) : (
        <>
          {about}
          <Doing of={test} /><Failed of={test} onFix={fix} />
          {!feed && <SignIn {...sign} go={press} />}
          {(standard || feed) && <><Field label="Address" auto="address" value={typed.address} onChange={(address) => set({ address })} error={test.bad('address')} /><Fix at="address" {...sign} /></>}
          <Field label="Name in movo" value={typed.name} onChange={(name) => set({ name })} error={problem(save.error, 'name') ?? problem(save.error)} />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 2, marginBottom: 14 }}>{!t && <Button icon="refresh" onPress={() => void run()}>Test again</Button>}<Button danger icon="trash" busy={drop.busy} onPress={drop.press}>Remove</Button></View>
        </>
      )}
    </Sheet>
  );
}
