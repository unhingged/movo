import { useRouter, type Href } from 'expo-router';
import { Fragment } from 'react';
import { problem } from '@/api/client';
import { View } from 'react-native';
import { left, release, size, useAct, useApps, useRequests, useTestApp, waitsForApp } from '@/api/downloads';
import { useIndexers } from '@/api/indexers';
import type { Need } from '@/api/needs';
import type { AppView, DownloadView, FiledView, TitleRef } from '@/api/types';
import { Bar, Button, Glyph, Poster, Press, Row, WrongHere } from '@/kit';
import { ago, Icon, MONO, T, useColours } from '@/look';
import { NeedRow } from '@/phone/needs/NeedRow';
import { Acts } from './lines';

/* The rows that only whoever runs movo sees, on a tablet. After web/src/slices/downloads, requests/Overview.tsx and notify/Health.tsx. */

const sheet = (what: string, id?: string): Href => ({ pathname: '/sheet/connection', params: id ? { what, id } : { what } });
export const Small = ({ of: t }: { of: TitleRef }) => <Poster id={t.id} title={t.name} size="s" quiet none={!t.id} />;

/** Nothing to do here, and that is good. */
export const Calm = ({ title, children }: { title: string; children: string }) => (
  <View accessible style={{ flexDirection: 'row', gap: 14, paddingTop: 6, paddingHorizontal: 4, paddingBottom: 30 }}>
    <Icon name="checkcircle" size={26} tone="ready" />
    <View style={{ flex: 1 }}><T kind="strong" style={{ lineHeight: 24 }}>{title}</T><T tone="label2" style={{ maxWidth: 460 }}>{children}</T></View>
  </View>
);

export function Chips({ of }: { of: string[] }) {
  const c = useColours();
  return of.length ? <View accessible accessibilityLabel={`Tags: ${of.join(', ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 5, marginTop: 6 }}>{of.map((t) => <View key={t} style={{ paddingVertical: 1, paddingHorizontal: 8, borderRadius: 6, backgroundColor: c.fill }}><T tone="label2" style={{ fontSize: 12, lineHeight: 18, letterSpacing: -0.2, fontWeight: '500' }}>{t}</T></View>)}</View> : null;
}

/** The folders a download goes through, and the one it is in now. */
function Way({ way, at }: { way: string[]; at: number }) {
  const c = useColours(), mono = { ...MONO, fontSize: 12, lineHeight: 20 } as const;
  return (
    <View accessible accessibilityLabel={`Its way: ${way.map((p, i) => (i === at ? `${p}, where it is now` : p)).join(', then ')}`} style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: 6, marginTop: 5 }}>
      {way.map((p, i) => <Fragment key={i}>{i > 0 && <T style={{ fontSize: 15, lineHeight: 20, color: c.label3 }}>›</T>}{i === at && <View style={{ width: 7, height: 7, borderRadius: 7, backgroundColor: c.run }} />}<T style={{ ...mono, flexShrink: 1, ...(i === at ? { color: c.run, fontWeight: '700' } : { color: c.label2 }) }}>{p}</T></Fragment>)}
    </View>
  );
}

/** One download, with everything about it: what it is, how far, where it is, and what can be done. */
export function PadLoading({ of: d }: { of: DownloadView }) {
  const router = useRouter(), act = useAct(d.id), name = d.title.name, percent = Math.round(d.percent), stuck = d.stuck, page = d.requestId ? { pathname: '/request/[id]', params: { id: d.requestId } } as const : null;
  const what = [release(d.facts) || d.what, d.size > 0 && size(d.size), d.app && `in ${d.app}`].filter(Boolean).join(', ');
  const at = d.state === 'filing' ? stuck?.text ?? d.detail : stuck ? `${percent}%. ${stuck.text}` : d.paused ? `Paused at ${percent}%` : d.speed > 0 ? [`${percent}%, ${size(d.speed)} a second`, left(d.secondsLeft)].filter(Boolean).join('. ') : d.state === 'starting' ? d.detail : `${percent}%, waiting for somebody who shares it`;
  const words = (
    <View style={{ flexDirection: 'row', gap: 12 }}>
      <Small of={d.title} />
      <View style={{ flex: 1, minWidth: 0 }}>
        <T style={{ fontWeight: '600' }}>{name}</T>
        {!!what && <T kind="tiny" tone="label2" num>{what}</T>}
        <View style={{ marginTop: 8, marginBottom: 6 }}><Bar at={(d.copy?.percent ?? d.percent) / 100} tone={stuck ? 'need' : d.paused ? 'off' : 'run'} high={6} /></View>
        <T kind="tiny" tone="label2" num>{at}</T>
        <WrongHere wrong={problem(act.error)} />
        {d.way.length > 0 && <Way way={d.way} at={d.at} />}
        <Chips of={d.tags} />
      </View>
    </View>
  );
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 12, paddingHorizontal: 14, paddingVertical: 12 }}>
      <Press style={{ flex: 1 }} round={8} sink={1} label={[name, what, at].filter(Boolean).join(', ')} onPress={() => router.push(page ?? sheet('download', d.id))}>{words}</Press>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
        {stuck ? (page && stuck.code !== 'client' ? <Button label={`See options for ${name}`} onPress={() => router.push(page)}>See options</Button> : <Button icon="refresh" label={`Try ${name} again`} busy={act.isPending} onPress={() => act.mutate('retry')}>Try again</Button>)
          : d.state === 'downloading' && <Button round icon={d.paused ? 'play' : 'pause'} busy={act.isPending} feel="choose" label={`${d.paused ? 'Resume' : 'Pause'} ${name}`} onPress={() => act.mutate(d.paused ? 'resume' : 'pause')} />}
        <Button round icon="trash" label={`Remove ${name}`} onPress={() => router.push(sheet('remove', d.id))} />
      </View>
    </View>
  );
}

/** What movo put in the library lately. Pressing it opens it, to put it right. */
export function PadFiled({ of: x }: { of: FiledView }) {
  const router = useRouter();
  return <Row img={<Small of={x.title} />} title={x.title.name} label={`${x.title.name}, in ${x.path}, ${ago(x.at)}`} sub={<><T tone="label2" style={{ ...MONO, fontSize: 12, lineHeight: 18 }}>{x.path}</T><Chips of={x.tags} /></>} trail={<T kind="tiny" tone="label2" num>{ago(x.at)}</T>} onPress={() => router.push(sheet('filed', x.id))} />;
}

const Test = ({ of: a, test }: { of: AppView; test: ReturnType<typeof useTestApp> }) => <Button icon="refresh" busy={test.isPending} label={`Test ${a.name} again`} onPress={() => test.mutate()}>{test.isPending ? 'Testing' : 'Test again'}</Button>;
/** Tries a silent app again, where it is said that it is silent. Without an answer that stands under the button. */
export function TestApp({ of: a }: { of: AppView }) {
  const test = useTestApp(a.kind, a.name, waitsForApp(useRequests()));
  return <><Test of={a} test={test} /><WrongHere wrong={problem(test.error)} style={{ width: '100%' }} /></>;
}
/** The same as a line under "Needs you". */
function AppNeed({ of: n, app: a }: { of: Need; app: AppView }) {
  const router = useRouter(), test = useTestApp(a.kind, a.name, waitsForApp(useRequests()));
  return <Acts img={<Glyph icon={n.icon} tone={n.tone} />} title={n.title} sub={n.text} wrong={problem(test.error)} onPress={() => router.push(n.go)}><Test of={a} test={test} /></Acts>;
}

/** Something that needs whoever runs movo, with the button that helps at its end. What can only be done in a browser leads to the page that says so. */
export function PadNeed({ of: n }: { of: Need }) {
  const router = useRouter(), app = useApps().data?.find((a) => n.id === `app-${a.kind.toLowerCase()}`), site = useIndexers().data?.find((x) => n.id === `indexer-${x.id}`), go = typeof n.go === 'object' ? n.go.pathname : n.go;
  const [text, to]: [string, Href] | [] = n.id === 'space' ? ['Make room', sheet('room')] : n.id === 'no-indexer' ? ['Add an indexer', sheet('add')] : site?.trouble?.act ? [site.trouble.act, sheet('edit', site.id)] : n.id.startsWith('check-') || n.id === 'asks' ? ['Answer', n.go]
    : n.id.startsWith('wrong-') ? [go === '/checks' ? 'Say what it is' : 'Look', n.go] : n.id.startsWith('full-') || n.icon === 'requests' ? ['See options', n.go] : go === '/subtitles' && n.icon === 'captions' ? [/the key/.test(n.title) ? 'Change the key' : 'Sign in again', n.go] : n.icon === 'captions' ? ['Look', n.go] : [];
  if (app) return <AppNeed of={n} app={app} />;
  if (!text) return <NeedRow of={n} />;
  return <Acts img={n.poster ? <Poster id={n.poster.id} title={n.poster.name} size="s" quiet /> : <Glyph icon={n.icon} tone={n.tone} />} title={n.title} sub={n.text} onPress={() => router.push(n.go)}><Button label={`${text}. ${n.title}`} onPress={() => router.push(to!)}>{text}</Button></Acts>;
}
