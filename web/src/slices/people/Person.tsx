import { useMutation } from '@tanstack/react-query';
import { useId, useState } from 'react';
import { useNavigate, useParams } from 'react-router';
import { api, ApiProblem, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import type { Limit, LimitPer, PersonPage, Role } from '../../api/types';
import { Button, Empty, Face, Group, Load, many, Note, Page, Row, Seg, Sheet, Slot, Toggle, useAsk, useToast } from '../../kit';
import { limitText, low, mayAsk, ROLE, useLeft, usePersonPage } from './api';
import { Devices } from './Devices';
import { Roles } from './Invite';
import LinkSheet from './LinkSheet';
import './people.css';

export default function Person() {
  const page = usePersonPage(useParams().id ?? ''), gone = page.error instanceof ApiProblem && page.error.status === 404;
  return (
    <Page title={gone ? '' : page.data?.person.name ?? ''}>
      {gone ? <Empty icon="person" title="This person is gone" action={<Button to="/people">All people</Button>}>Their account was removed.</Empty> : <Load of={page}>{(p) => <About page={p} />}</Load>}
    </Page>
  );
}

function About({ page: { person: p, devices, may } }: { page: PersonPage }) {
  const { id: my, role: mine } = usePerson(), me = my === p.id, left = useLeft().data, ask = useAsk(), toast = useToast(), navigate = useNavigate(), head = useId(), [sheet, setSheet] = useState<'limit' | 'link'>(), at = `/people/${p.id}` as const;
  // The page shows what is true, so it asks again before the next press
  const again = () => queries.invalidateQueries({ queryKey: ['people'] });
  const role = useMutation({ mutationFn: (to: Role) => api('PUT', `${at}/role`, { role: to }), onSuccess: again });
  const asking = useMutation({ mutationFn: (to: { skipsApproval: boolean; limit: Limit | null }) => api('PUT', `${at}/asking`, to), onSuccess: again });
  const hand = useMutation({ mutationFn: () => api('POST', `${at}/owner`), onSuccess: async () => { await Promise.all([again(), queries.invalidateQueries({ queryKey: ['me'] })]); toast(`${p.name} runs movo now`); } });
  const remove = useMutation({ mutationFn: () => api('DELETE', at), onSuccess: () => { void navigate('/people', { replace: true }); toast(`${p.name} removed`); } });
  const wrong = [role, asking, hand, remove].map((m) => problem(m.error)).find(Boolean);

  const handOver = async () => { if (await ask({ title: `Hand movo to ${p.name}?`, text: `${p.name} becomes the owner and decides who else runs movo. You stay as an admin. Only ${p.name} can give it back.`, ok: 'Hand it over', danger: true })) hand.mutate(); };
  const drop = async () => { if (await ask({ title: `Remove ${p.name}?`, text: 'They are signed out everywhere and their waiting requests are cancelled. Titles in the library stay.', ok: 'Remove', danger: true })) remove.mutate(); };
  return (
    <>
      <div className="ad-who"><Face of={p} /><p className="soft">{`Signs in with ${p.via === 'jellyfin' ? 'a Jellyfin account' : 'a movo account'}. Last here: ${p.seenAt ? low(p.seenAt) : 'not yet'}.`}</p></div>
      {wrong && <Note tone="fail" title={wrong} />}
      {may.change ? (
        <section className="group">
          <h2 id={head}>Role</h2>
          <Roles now aria-labelledby={head} roles={may.roles} value={role.isPending ? role.variables : p.role} busy={role.isPending} onChange={(to) => role.mutate(to)} />
          {mine !== 'owner' && <p className="foot">Only the owner can make somebody an admin.</p>}
        </section>
      ) : <Group head="Role"><Row icon="key" title={ROLE[p.role].name} sub={ROLE[p.role].can} /></Group>}
      {p.role === 'member' && (
        <Group head="Requests">
          <Row title="Approve without asking" sub="Requests start right away" trail={<Toggle on={asking.isPending ? asking.variables.skipsApproval : p.skipsApproval} label={`Approve ${p.name}'s requests without asking`} onChange={(on) => asking.mutate({ skipsApproval: on, limit: p.limit })} />} />
          <Row title="Limit" sub={mayAsk(p, left?.[p.id])} onClick={() => setSheet('limit')} />
        </Group>
      )}
      <Slot name="person-requests" personId={p.id} />
      <Devices devices={devices} path={me ? '/account/devices' : `${at}/devices`} may={me || may.change} />
      {may.change && p.via === 'movo' && <Group><Row icon="link" title="Make a link for a new password" sub="For somebody who forgot theirs" onClick={() => setSheet('link')} /></Group>}
      {may.handOver && <Group><Row icon="person" title={`Hand movo to ${p.name}`} sub="They become the owner, you stay as an admin" onClick={() => void handOver()} /></Group>}
      {may.change && <Button danger busy={remove.isPending} onClick={() => void drop()}>Remove from movo</Button>}
      {sheet === 'limit' && <LimitSheet name={p.name} limit={p.limit} busy={asking.isPending} error={problem(asking.error, 'limit')} onClose={() => setSheet(undefined)} onSave={(limit) => asking.mutate({ skipsApproval: p.skipsApproval, limit }, { onSuccess: () => { setSheet(undefined); toast(limitText(limit)); } })} />}
      {sheet === 'link' && <LinkSheet personId={p.id} onClose={() => setSheet(undefined)} />}
    </>
  );
}

function LimitSheet({ name, limit, busy, error, onSave, onClose }: { name: string; limit: Limit | null; busy: boolean; error?: string; onSave: (limit: Limit | null) => void; onClose: () => void }) {
  const [per, setPer] = useState<LimitPer | 'none'>(limit?.per ?? 'none'), [n, setN] = useState(limit?.count ?? 5);
  return (
    <Sheet size="s" title={`Limit for ${name}`} onClose={onClose} main={{ label: 'Save', busy, onClick: () => onSave(per === 'none' ? null : { count: n, per }) }}>
      <p className="soft ad-lead">Declined requests don't count.</p>
      <Seg<LimitPer | 'none'> label="How often" items={[['none', 'No limit'], ['week', 'Per week'], ['month', 'Per month']]} value={per} onChange={setPer} />
      {per === 'none' ? <div className="ad-gap" /> : (
        <div className="ad-step">
          <b className="num" aria-live="polite">{many(n, 'request')} a {per}</b>
          <span><Button round icon="minus" label="One less" disabled={n <= 1} onClick={() => setN(n - 1)} /><Button round icon="plus" label="One more" disabled={n >= 50} onClick={() => setN(n + 1)} /></span>
        </div>
      )}
      {error && <Note tone="fail" title={error} />}
    </Sheet>
  );
}
