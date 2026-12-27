import { useMutation } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { api, keep, problem } from '../../api/client';
import { usePerson } from '../../api/me';
import type { HealthGroup, HealthLine, HealthView } from '../../api/types';
import { Button, Group, Icon, Load, many, Note, Page, Slot, Tag, useToast, type IconName } from '../../kit';
import type { Need } from '../../slice';
import { routes, useNeeds } from '../../slices';
import { askAgain, unwell, useHealth } from './api';
import './notify.css';

const HEAD: Record<HealthGroup, string> = { files: 'Files', finding: 'Finding releases', programs: 'Other programs', safety: 'Safety' };

export default function Health() {
  const health = useHealth(), toast = useToast(), needs = useNeeds();
  const check = useMutation({
    mutationFn: () => api<HealthView>('POST', '/health/check'),
    onSuccess: (now) => {
      void keep(['health'], now);
      const n = unwell(now).length;
      toast(n ? `${many(n, 'thing')} still ${n === 1 ? 'needs' : 'need'} a look` : 'Everything is fine');
    },
  });
  return (
    <Page title="Health" tools={<Button icon="refresh" busy={check.isPending} onClick={() => check.mutate()}>{check.isPending ? 'Checking' : 'Check again'}</Button>}>
      {problem(check.error) && <Note tone="fail" title="movo couldn't check">{problem(check.error)}</Note>}
      <Load of={health}>{(h) => (
        <>{h.groups.map((g) => g.lines.length > 0 && <Group key={g.group} head={HEAD[g.group]}>{g.lines.map((l) => <Line key={l.id} of={l} need={l.level === 'fine' ? undefined : needs.find((n) => n.id === l.id)} />)}</Group>)}</>
      )}</Load>
      <Slot name="need-window" />
    </Page>
  );
}

/** What is wrong looks the same here as under Needs you on the overview, with the same buttons. */
function Line({ of: l, need }: { of: HealthLine; need?: Need }) {
  if (need) return <Shape id={l.id} icon={need.icon ?? l.icon} tone={need.tone ?? 'need'} title={need.title} text={need.text}>{need.acts}</Shape>;
  const fine = l.level === 'fine';
  return <Shape id={l.id} icon={l.icon} tone={l.off ? undefined : fine ? 'ready' : 'need'} title={l.title} text={l.text}>{fine && !l.off ? <Tag tone="ready" icon="check">Fine</Tag> : <Act of={l} />}</Shape>;
}

const Shape = ({ id, icon, tone, title, text, children }: { id: string; icon?: string | null; tone?: string; title: string; text: string; children?: ReactNode }) => (
  <div className="row ad-line" data-k={id}>
    <span className={`glyph ${tone ?? ''}`}><Icon name={(icon ?? 'info') as IconName} /></span>
    <span className="body"><b>{title}</b><small>{text}</small></span>
    <span className="ad-acts">{children}</span>
  </div>
);

function Act({ of: { act, path } }: { of: HealthLine }) {
  const role = usePerson().role, toast = useToast(), to = act?.open ?? path;
  const post = useMutation({ mutationFn: () => api('POST', act!.post as `/${string}`), onSuccess: () => { if (act!.post === '/backup') toast('Copy saved'); }, onError: (e) => toast(e.message), onSettled: () => askAgain(['health'], ['notify']) });
  if (!act) return null;
  if (act.post) return <Button busy={post.isPending} onClick={() => post.mutate()}>{act.label}</Button>;
  // Some pages are the owner's. A button that leads to a closed door helps nobody
  const roles = routes.find((r) => r.path === to?.split('?')[0])?.roles;
  return to && (!roles || roles.includes(role)) ? <Button to={to}>{act.label}</Button> : null;
}
