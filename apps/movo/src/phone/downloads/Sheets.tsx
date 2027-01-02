import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { api, ApiProblem, problem } from '@/api/client';
import { answered, at, host, kindOf, parts, previewFix, release, said, size, useAct, useApps, useDownloads, useRequests, useSaid, useTestApp, waitsForApp } from '@/api/downloads';
import type { FixChange, Settled } from '@/api/types';
import { useSession } from '@/api/session';
import { ask, Button, Group, Load, Note, Poster, Row, Sheet, toast, WrongHere } from '@/kit';
import { CORNER, FIXED, gb, haptic, many, SIZE, STUCK, T, useColours } from '@/look';
import { Path } from '@/phone/requests/view';
import { TagsFolder } from '@/phone/parts/TagsFolder';
import { useRemove } from './model';
import { setBy, useBy, useMakeRoom, useNoSpace, useStock } from './room';
import { ORDERS } from './stock';

const Lead = ({ children }: { children: ReactNode }) => <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>{children}</T>;
const Wrong = ({ of: e }: { of: unknown }) => { const s = e ? said(e) : undefined; if (!s) return null; const [title, text] = parts(s); return <Note tone="fail" title={title}>{text || undefined}</Note>; };

// ---------- A program that doesn't answer ----------

export function AppSheet({ id }: { id: string }) {
  const { base } = useSession();
  const a = useApps().data?.find((x) => x.kind === id), waiting = waitsForApp(useRequests()), test = useTestApp(a?.kind ?? 'qBittorrent', a?.name ?? 'It', waiting);
  if (!a) return <Sheet title="Download app" cancel="Close">{null}</Sheet>;
  if (a.answers) return <Sheet title={a.name} cancel="Close"><Note tone="ready" title="It answers again">Everything that was waiting is on its way.</Note></Sheet>;
  return (
    <Sheet title={a.name} cancel="Close">
      <Note tone="need" title={a.trouble ? parts(a.trouble)[0] : 'No answer'}>{`${a.trouble ? parts(a.trouble)[1] || `movo asked ${host(a.address)}.` : `movo asked ${host(a.address)} and heard nothing.`}${waiting ? ` ${many(waiting, 'title')} ${waiting > 1 ? 'are' : 'is'} waiting for it.` : ''}`}</Note>
      <View style={{ gap: 8, marginHorizontal: 2, marginBottom: 20 }}>
        {[a.refused ? `See if you can still sign in to ${a.name}. It answers, but it refuses the name, password or key that movo has.` : `See if ${a.name} is running on that computer, and start it if it isn't.`, 'Then check again here.'].map((s, i) => <View key={s} accessible style={{ flexDirection: 'row' }}><T num style={{ minWidth: 23, paddingRight: 5 }}>{i + 1}.</T><T style={{ flex: 1 }}>{s}</T></View>)}
      </View>
      <Button main big wide busy={test.isPending} onPress={() => test.mutate()}>{test.isPending ? 'Checking' : 'Check again'}</Button>
      <WrongHere wrong={problem(test.error)} center style={{ marginHorizontal: 12, marginTop: 12 }} />
      <T kind="small" tone="label2" center style={{ marginHorizontal: 12, marginTop: 12 }}>{`A new address or password is set in a browser, at ${host(base ?? '')}.`}</T>
    </Sheet>
  );
}

// ---------- Removing one ----------

/** check: it waits for an answer. */
export function RemoveSheet({ id, check }: { id: string; check?: boolean }) {
  const router = useRouter(), { d, asked, next, setNext, go, says } = useRemove(id, !!check, (said) => { router.back(); if (said) toast(said); });
  if (!d) return <Sheet title="Remove" cancel="Close"><Note title="This download is gone">It was removed, or it is in the library already.</Note></Sheet>;
  return (
    <Sheet title={`Remove ${d.title.name}`} ok="Remove" danger busy={go.isPending} onOk={() => go.mutate()}>
      <Wrong of={go.error} />
      <Lead>{says}</Lead>
      {asked && <Group><Row title="Look for another release" sub="movo never takes this one again" chosen={next === 'other'} onPress={() => setNext('other')} /><Row title="Stop looking" sub="The request ends, and whoever asked is told" chosen={next === 'stop'} onPress={() => setNext('stop')} /></Group>}
    </Sheet>
  );
}

/** Something nobody asked for has no page of its own, so what movo knows about it is here. */
export function DownloadSheet({ id }: { id: string }) {
  const router = useRouter(), d = useDownloads().data?.now.find((x) => x.id === id), act = useAct(id);
  if (!d) return <Sheet title="Download" cancel="Close"><Note title="This download is gone">It was removed, or it is in the library already.</Note></Sheet>;
  return (
    <Sheet title={d.title.name} cancel="Close">
      <Wrong of={act.error} />
      {d.stuck && <Note tone="need" title={STUCK[d.stuck.code]} actions={<Button icon="refresh" busy={act.isPending} onPress={() => act.mutate('retry')}>Try again</Button>}>{d.stuck.text}</Note>}
      <Group foot="Nobody asked for it. Somebody added it in the download app.">
        <Row icon="download" title={[release(d.facts) || d.what, d.size > 0 && size(d.size)].filter(Boolean).join(', ')} sub={d.app ? `In ${d.app}` : undefined} />
        <View style={{ paddingHorizontal: 16, paddingVertical: 12, gap: 4 }}><T>Its way</T>{d.way.map((p, i) => <View key={i} style={{ flexDirection: 'row', gap: 8 }}><T kind="small" tone={i === d.at ? 'run' : 'label2'} num>{i + 1}</T><Path>{p}</Path></View>)}</View>
        <View style={{ paddingHorizontal: 16, paddingVertical: 12 }}><Path>{d.release}</Path></View>
      </Group>
      <Button danger big wide icon="trash" onPress={() => router.replace({ pathname: '/sheet/connection', params: { what: 'remove', id } })}>Remove</Button>
    </Sheet>
  );
}

// ---------- No room ----------

/** The folder a film downloads to has no room for the next one, or it isn't there. */
export function SpaceSheet({ id }: { id: string }) {
  const router = useRouter(), s = useNoSpace(id, () => router.back());
  if (!s) return <Sheet title="No room" cancel="Close"><Note tone="ready" title="It has room again">The download carries on.</Note></Sheet>;
  return (
    <Sheet title={s.title} cancel="Close">
      {s.ready && (
        <>
          <Lead>{s.says}</Lead>
          <Wrong of={s.error} />
          {s.go && <Button main big wide busy={s.go.busy} onPress={s.go.press} style={{ marginBottom: 22 }}>Download it there</Button>}
          {s.inside.length > 0 && <Group head={`In ${s.temp} now`} foot="Each one leaves as soon as it's complete.">{s.inside.map((x) => <Row key={x.id} img={<Poster id={x.title.id} title={x.title.name} size="s" quiet none={!x.title.id} />} title={x.title.name} sub={x.sub} />)}</Group>}
          <T kind="small" tone="label2" style={{ marginHorizontal: 4 }}>{s.foot}</T>
        </>
      )}
    </Sheet>
  );
}

/** Deletes titles for good, so that a request that waits for room can go on. The largest first. */
export function RoomSheet() {
  const router = useRouter(), r = useMakeRoom(ask, () => router.back());
  return (
    <Sheet title="Make room" ok={r.ok} danger busy={r.busy} off={r.off} onOk={() => void r.drop()}>
      <Lead>{r.says}</Lead>
      <Wrong of={r.error} />
      {r.kept && <Note tone="need" title={r.kept.title}>{r.kept.text}</Note>}
      <Load of={r.q}>{() => (
        <>
          {r.free && <T num accessibilityLiveRegion="polite" style={{ marginHorizontal: 4, marginBottom: 12 }}><T kind="strong" num>{r.free[0]}</T><T num tone="label2">{r.free[1]}</T></T>}
          {!!r.which && <T kind="small" num tone="label2" style={{ marginHorizontal: 4, marginBottom: 10 }}>{r.which}</T>}
          {!r.titles.length ? <T kind="small" tone="label2" style={{ marginHorizontal: 4, marginBottom: 20 }}>{r.foot}</T> : <Group foot={r.foot}>
            {r.titles.map(({ id, name, on, sub, flip }) => { const img = <Poster id={id} title={name} size="s" quiet />; return flip ? <Row key={id} img={img} title={name} sub={sub} several chosen={on} label={`${name}, ${sub}`} onPress={flip} /> : <Row key={id} img={img} title={name} sub={sub} />; })}
          </Group>}
          {r.broke && <Note tone="need" title="The next ones didn't load">{r.broke}</Note>}
          {r.more && <View style={{ marginTop: -8, marginBottom: 20 }}><Button big wide busy={r.more.busy} onPress={r.more.press}>Show more</Button></View>}
        </>
      )}</Load>
    </Sheet>
  );
}

/** The order of all titles. */
export function OrderSheet() {
  const router = useRouter(), by = useBy(), old = !!useStock().data?.old;
  return <Sheet title="Order" cancel="Done"><Group>{ORDERS.filter(([k]) => !old || k !== 'oldest').map(([k, text]) => <Row key={k} title={text} chosen={by.sort === k} onPress={() => { haptic.choose(); setBy({ sort: k }); router.back(); }} />)}</Group></Sheet>;
}

// ---------- Something in the wrong place ----------

const useFix = (id: string, change: Partial<FixChange>, on: boolean) => useQuery({ enabled: on && !!id, queryKey: ['library', 'fix', id, change], queryFn: () => previewFix(id, change), placeholderData: keepPreviousData, staleTime: 0, gcTime: 0, retry: false });

/** Puts something right that is in the library already: other tags, another folder. id: what movo filed, or a title of the library. */
export function FiledSheet({ id }: { id: string }) {
  const router = useRouter(), c = useColours(), [change, setChange] = useState<Partial<FixChange>>({}), [going_, setGoing] = useState(false), q = useFix(id, change, !going_), x = q.data, say = useSaid();
  const save = useMutation({
    mutationFn: () => api<Settled>('POST', `/downloads/${at(id)}/fix`, { titleId: null, tags: null, folderId: null, ...change }),
    onMutate: () => setGoing(true), onError: () => setGoing(false),
    onSuccess: async (s) => { const name = x!.title.name, folder = s.folder ?? x!.goes; router.back(); say(s, x!.moves ? `${name} is in ${folder} now` : `Tags of ${name} saved`, `movo moves ${name} to ${folder}`); await answered(); },
  });
  if (q.error instanceof ApiProblem && q.error.status === 404) return <Sheet title="Folder and tags" cancel="Close"><Note tone="run" title="This title is gone">It isn't in the library any more.</Note></Sheet>;
  return (
    <Sheet title={x?.title.name ?? 'Folder and tags'} ok={x?.changed ? (x.moves ? 'Move it' : 'Save') : undefined} cancel={x?.changed ? 'Cancel' : 'Done'} busy={save.isPending} off={q.isPlaceholderData || !!q.error} onOk={() => save.mutate()}>
      <Wrong of={save.error ?? (x && q.error)} />
      <Load of={q}>{(v) => (
        <>
          <View style={{ flexDirection: 'row', gap: 16, marginBottom: 22 }}><Poster id={v.title.id} title={v.title.name} size="m" quiet style={{ width: 84 }} /><View style={{ flex: 1, gap: 4 }}><T tone="label2">{`${kindOf(v.title)}. ${gb(v.size)}`}</T><T selectable style={{ fontFamily: FIXED, fontSize: 15, lineHeight: 22 }}>{v.path}</T><Button icon="search" style={{ marginTop: 4 }} onPress={() => router.replace({ pathname: '/checks', params: { title: v.title.id } })}>Another title</Button></View></View>
          {v.busy ? <Note tone="run" title="movo is still working on this one">You can change it as soon as its files are in place.</Note> : (
            <>
              <TagsFolder tags={v.tags.map((t) => ({ id: t.tag, name: t.name, on: t.on }))} onTags={(tags) => setChange({ ...change, tags, folderId: null })} folder={v.folderId ?? ''} byTags={v.byTags} folders={v.folders} onFolder={(folderId) => setChange({ ...change, folderId })} />
            </>
          )}
          {v.moves && <View style={{ borderRadius: CORNER.card(SIZE.box), backgroundColor: c.card, padding: 16, gap: 3, marginBottom: 14 }}><T kind="small" tone="label2">It goes to</T><Path>{v.goes}</Path><T kind="small" tone="label2">{v.oneDisk ? 'Same disk, so it takes no time.' : 'It has to be copied, so it takes a few minutes.'}</T></View>}
          {v.changed && <T kind="small" tone="label2" style={{ marginHorizontal: 4 }}>{`movo remembers this for ${v.title.name}${v.title.kind === 'series' ? ', so the next season goes there too' : ''}.`}</T>}
        </>
      )}</Load>
    </Sheet>
  );
}
