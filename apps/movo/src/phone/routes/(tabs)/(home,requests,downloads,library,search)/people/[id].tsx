import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { ApiProblem, problem, runs, usePerson } from '@/api/client';
import { low, mayAsk, ROLE, useLeft, usePersonActs, usePersonPage } from '@/api/people';
import { useMoving, useNewest } from '@/api/requests';
import type { PersonPage } from '@/api/types';
import { ask, Button, Empty, Face, Group, Line, Load, Note, Page, Poster, Row, short, Switched, toast } from '@/kit';
import { haptic, say, T, useRoomy } from '@/look';
import { long, PadMoving } from '@/phone/pad/lines';
import { Devices } from '@/phone/parts/Devices';

export default function Person() {
  const { id } = useLocalSearchParams<{ id: string }>(), page = usePersonPage(id), router = useRouter(), gone = page.error instanceof ApiProblem && page.error.status === 404;
  return (
    <Page title={gone ? '' : page.data?.person.name ?? '\u00a0' /* An empty title makes the bar low, and the name would then come up small */} large onRefresh={page.refetch}>
      {gone ? <Empty icon="person" title="This person is gone" action={<Button onPress={() => router.back()}>All people</Button>}>Their account was removed.</Empty> : <Load of={page}>{(p) => <About of={p} />}</Load>}
    </Page>
  );
}

function About({ of: { person: p, devices, may } }: { of: PersonPage }) {
  const me = usePerson(), self = me.id === p.id, left = useLeft().data, router = useRouter(), pad = useRoomy(), { role, asking, remove } = usePersonActs(p.id), wrong = [role, asking, remove].map((m) => problem(m.error)).find(Boolean), open = (what: string) => router.push({ pathname: '/sheet/person', params: { what, id: p.id } });
  const drop = async () => {
    if (!(await ask({ title: `Remove ${p.name}?`, text: 'They are signed out everywhere and their waiting requests are cancelled. Titles in the library stay.', ok: 'Remove', danger: true }))) return;
    remove.mutate(undefined, { onSuccess: () => { haptic.done(); router.back(); toast(`${short(p.name)} removed`); } });
  };
  const about = `Signs in with ${p.via === 'jellyfin' ? 'a Jellyfin account' : 'a movo account'}. Last here: ${p.seenAt ? low(p.seenAt) : 'not yet'}.`, now = role.isPending ? role.variables : p.role;
  const asks = p.role === 'member' && (
        <Group head="Requests">
          <Switched title="Approve without asking" sub="Requests start right away" on={asking.isPending ? asking.variables.skipsApproval : p.skipsApproval} onChange={(on) => asking.mutate({ skipsApproval: on, limit: p.limit })} />
          <Row title="Limit" sub={(pad ? long(mayAsk(p, left?.[p.id])) : mayAsk(p, left?.[p.id]))} onPress={() => open('limit')} />
        </Group>
      );
  const roles = may.change ? (
        <Group head="Role" foot={me.role === 'owner' ? undefined : 'Only the owner can make somebody an admin.'}>
          {may.roles.map((r) => <Row key={r} title={ROLE[r].name} sub={ROLE[r].can} chosen={now === r} onPress={() => { if (now !== r && !role.isPending) { haptic.choose(); role.mutate(r); } }} />)}
        </Group>
      ) : <Group head="Role"><Row icon="key" title={ROLE[p.role].name} sub={ROLE[p.role].can} /></Group>;
  return (
    <>
      {pad ? <View style={{ flexDirection: 'row', alignItems: 'center', gap: 14, marginBottom: 24 }}><Face of={p} size={52} /><T tone="label2" style={{ flex: 1 }}>{about}</T></View>
        : <View style={{ alignItems: 'center', gap: 10, paddingBottom: 22 }}><Face of={p} size={84} /><T tone="label2" center>{about}</T></View>}
      {wrong && <Note tone="fail" title={wrong} />}
      {pad ? <>{roles}{asks}</> : <>{asks}{roles}</>}
      {runs(me) && <Asked id={p.id} />}
      <Devices head="Devices" devices={devices} path={self ? '/account/devices' : `/people/${encodeURIComponent(p.id)}/devices`} may={self || may.change} mine={self} />
      {may.change && p.via === 'movo' && <Group><Row icon="key" title="Help with a new password" sub="A link for somebody who forgot theirs" onPress={() => open('link')} /></Group>}
      {may.change && <Button big wide danger busy={remove.isPending} onPress={() => void drop()}>Remove from movo</Button>}
      {may.handOver && <T kind="small" tone="label2" center style={{ marginTop: 16 }}>{`Making ${p.name} the owner is done in a browser.`}</T>}
    </>
  );
}

/** The newest things somebody asked for. */
function Asked({ id }: { id: string }) {
  const some = useMoving(useNewest(id).data ?? []), router = useRouter(), pad = useRoomy();
  if (pad && some.length) return <Group head="Asked for" inset={66}>{some.map((r) => <PadMoving key={r.id} of={r} />)}</Group>;
  return some.length ? <Group head="Asked for">{some.map((r) => <Row key={r.id} img={<Poster id={r.titleId} title={r.titleName} size="s" quiet />} title={r.titleName} sub={<Line of={r} />} label={`${r.titleName}, ${say(r).text}`} onPress={() => router.push(`/request/${encodeURIComponent(r.id)}`)} />)}</Group> : null;
}
