import { useIsFocused, useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View as Box } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { ApiProblem, queries, runs, usePerson, useReach } from '@/api/client';
import { failed, useParts, useRequest } from '@/api/requests';
import type { OldChoice, OldFile, RequestPage } from '@/api/types';
import { ask, Button, Empty, Load, Note, Page, Stale } from '@/kit';
import { useSayOver } from '@/kit/sayat';
import { list, SIZE, T, useLarge, usePad, usePane } from '@/look';
import { Light } from '@/phone/parts/Light';
import { Within } from '@/phone/parts/Within';
import { Choices, Summary } from '@/phone/requests/Choices';
import { useSees } from '@/phone/requests/model';
import { deleteOld, oldPath } from '@/phone/requests/old';
import { Progress, Result } from '@/phone/requests/Result';
import { Cancel, Path, type SheetName, type View } from '@/phone/requests/view';
import { Ways } from '@/phone/requests/Ways';
import { Story, Who } from '@/phone/requests/Who';
import { cap, onItsWay, pieces } from '@/phone/requests/words';

/** A request with everything that can be changed or done with it: the choices, and what they get, in a bar that stays. On a tablet that stands beside them. */
export default function Request() {
  const { id = '' } = useLocalSearchParams<{ id: string }>(), router = useRouter(), me = usePerson(), page = useRequest(id), gone = page.error instanceof ApiProblem && page.error.status === 404;
  if (gone) return <Page title="Request"><Empty icon="requests" title="This request is gone" action={<Button onPress={() => router.navigate('/requests')}>{runs(me) ? 'All requests' : 'My requests'}</Button>}>It was cancelled or removed.</Empty></Page>;
  if (!page.data) return <Page title="Request"><Load of={page}>{() => null}</Load></Page>;
  return <Body key={id} p={page.data} />;
}

function Body({ p: page }: { p: RequestPage }) {
  const router = useRouter(), me = usePerson(), admin = runs(me), id = page.request.id, moves = useParts(id, page.request.state), { bottom } = useSafeAreaInsets(), { width } = usePane(), large = useLarge(), pad = usePad() && !large, [high, setHigh] = useState(160);
  // Without movo one can look, and nothing can be changed
  const away = useReach() === 'gone', sees = useSees(page, me.id, admin, away, moves), sheet = (what: SheetName) => router.push({ pathname: '/sheet/request', params: { id, what } });
  const v: View = { ...sees, sheet }, { p, open, pick, act, run } = v, r = p.request;
  const live = open || !!pick, wrong = failed(act.error), more = r.state !== 'asked' ? p.more : null, beside = width >= 700 && !large, bar = live && !beside && !large, here = useIsFocused();
  useSayOver(bar && here ? bottom + 8 + high : 0);
  const rest = (
    <>
      {open ? <Choices {...v} /> : <Summary {...v} />}
      {/* With very large text a bar would cover the page, so what they get stands right under the choices */}
      {live && large && <Result {...v} />}
      <Ways {...v} />
      {r.state !== 'asked' && <Story {...v} />}
      {open && r.state !== 'asked' && <Cancel {...v} />}
    </>
  );
  return (
    <Box style={{ flex: 1 }}>
      <Page title={r.titleName} large wide most={pad ? 816 : 980} onRefresh={() => queries.invalidateQueries({ queryKey: ['requests', 'one', id] })}>
        <Light within of={r.titleId} much={0.8} />
        <Within of={r.titleId} much={0.8}><Box style={{ width: '100%' }}>
          <Stale onAgain={() => queries.invalidateQueries({ queryKey: ['requests', 'one', id] })} />
          {wrong && <Note tone="fail" title={wrong} />}
          {!!p.fileProblem && <Note tone="need" title="movo couldn't use the file you chose" actions={<Button onPress={() => sheet('file')}>Choose another file</Button>}>{`${p.fileProblem}${onItsWay(r.state) ? ' Until then it looks for a release.' : ''}`}</Note>}
          {!!p.both && admin && !away && <Both {...v} />}
          {p.qualityGone && <Note tone="need" title={`The quality it was asked for is gone, so movo uses "${p.choices.all.find((q) => q.id === p.choices.default)?.name}"`}>{open ? 'You can choose another one below.' : undefined}</Note>}
          {more && admin && <Note tone="need" title={`${list(more.by.map((x) => x.name))} ${more.by.length > 1 ? 'ask' : 'asks'} for ${pieces(more.seasons, more.episodes)} too`} actions={<><Button busy={act.isPending} onPress={() => run('approve', `Approved. ${list(more.by.map((x) => x.name))} will hear about it.`)}>Approve</Button><Button onPress={() => sheet('decline')}>Decline</Button></>}>The rest is on its way already.</Note>}
          {more && !admin && <Note tone="off" title={`${cap(pieces(more.seasons, more.episodes))} ${more.seasons.length + more.episodes.length > 1 ? 'wait' : 'waits'} for a yes`}>{`${p.boss} decides about that. The rest is on its way.`}</Note>}
          {beside ? (
            <Box style={{ flexDirection: 'row', gap: 24, alignItems: 'flex-start' }}>
              <Box style={{ flex: 1, gap: 28 }}><Who {...v} calm={!live} />{rest}</Box>
              <Box style={{ width: pad ? 292 : 300 }}>{live ? <Result {...v} /> : <Progress {...v} />}</Box>
            </Box>
          ) : <Box style={{ gap: 28 }}><Box style={{ gap: 26, marginBottom: live ? -2 : 0 }}><Who {...v} calm={!live} />{!live && <Progress {...v} />}</Box>{rest}{bar && <Box style={{ height: high }} />}</Box>}
        </Box></Within>
      </Page>
      {bar && <Box pointerEvents="box-none" onLayout={(e) => setHigh(e.nativeEvent.layout.height)} style={{ position: 'absolute', left: 0, right: 0, bottom: bottom + 8, paddingHorizontal: SIZE.edge }}><Result {...v} bar /></Box>}
    </Box>
  );
}

/** movo was to replace a film from before it and didn't, so both are here. */
function Both({ p, act }: View) {
  const old = p.old, say = (gone: OldFile | null) => act.mutate({ act: 'old', body: { delete: gone } satisfies OldChoice });
  return (
    <Note tone="need" title="Two copies are here" actions={<>
      {old && <Button busy={act.isPending} onPress={() => void ask(deleteOld(old)).then((yes) => { if (yes) say(old); })}>Delete the old one</Button>}
      <Button disabled={act.isPending} onPress={() => say(null)}>Keep both</Button>
    </>}><T tone="label2">{p.both}{old && <> The older one is <Path>{oldPath(old)}</Path>.</>}</T></Note>
  );
}
