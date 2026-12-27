import { useMutation } from '@tanstack/react-query';
import { useMemo, useState } from 'react';
import { api, problem, queries } from '../../api/client';
import { usePerson } from '../../api/me';
import type { InviteLink, InviteView, Role } from '../../api/types';
import { Button, Code, copyText, Field, Icon, many, Note, Sheet, useToast } from '../../kit';
import { ROLE, useDoor } from './api';
import { qr } from './qr';
import { leaves, ReachNote } from './Reach';
import './people.css';

/** A link as a picture for a phone's camera. Always dark on white, or cameras don't read it. */
export function Qr({ text }: { text: string }) {
  const [size, path] = useMemo(() => {
    const code = qr(text);
    return [code?.length ?? 0, code?.map((row, y) => row.map((on, x) => (on ? `M${x} ${y}h1v1h-1z` : '')).join('')).join('') ?? ''];
  }, [text]);
  return size ? <svg className="ad-qr" viewBox={`-4 -4 ${size + 8} ${size + 8}`} role="img" aria-label="The link as a code to scan" shapeRendering="crispEdges"><rect x="-4" y="-4" width={size + 8} height={size + 8} fill="#fff" /><path d={path} fill="#111" /></svg> : null;
}

interface Choice { roles: Role[]; value: Role; onChange: (role: Role) => void; 'aria-label'?: string; 'aria-labelledby'?: string; busy?: boolean; now?: boolean }

/** One role from the ones this person may give. Arrow keys choose, as in any list of choices. now: a choice counts at once, so arrows only move, or somebody would be an admin in passing. */
export function Roles({ roles, value, onChange, busy, now, ...label }: Choice) {
  return (
    <div className="rows" role="radiogroup" {...label} aria-busy={busy} onKeyDown={(e) => {
      const step = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      const from = (document.activeElement as HTMLElement).dataset.role as Role, next = roles[(roles.indexOf(from) + step + roles.length) % roles.length]!;
      e.currentTarget.querySelector<HTMLElement>(`[data-role="${next}"]`)?.focus();
      if (!now) onChange(next);
    }}>
      {roles.map((r) => (
        <button key={r} type="button" className="row ad-radio" role="radio" data-role={r} aria-checked={value === r} tabIndex={value === r ? 0 : -1} onClick={() => value !== r && onChange(r)}>
          <span className="body"><b>{ROLE[r].name}</b><small>{ROLE[r].can}</small></span>
          <Icon name="check" />
        </button>
      ))}
    </div>
  );
}

/** "once, for 7 days" */
export const works = (i: InviteView) => `${i.times === 1 ? 'once' : `${i.times} times`}, for ${many(Math.max(1, Math.round((Date.parse(i.endsAt) - Date.parse(i.madeAt)) / 864e5)), 'day')}`;

/** Makes an invite, then shows its link. It works once and for seven days, and a member may ask for five titles a week. */
export function InviteSheet({ onClose }: { onClose: () => void }) {
  const owner = usePerson().role === 'owner', [role, setRole] = useState<Role>('member'), [made, setMade] = useState<InviteLink>();
  const make = useMutation({
    mutationFn: () => api<InviteLink>('POST', '/invites', { role, limit: role === 'member' ? { count: 5, per: 'week' } : null, skipsApproval: false, times: 1, endsAt: new Date(Date.now() + 7 * 864e5).toISOString() }),
    onSuccess: (link) => { void queries.invalidateQueries({ queryKey: ['invites'] }); setMade(link); },
  });
  if (made) return <ShareSheet made={made} onClose={onClose} />;
  return (
    <Sheet title="Invite someone" onClose={onClose} main={{ label: 'Create link', busy: make.isPending, onClick: () => make.mutate() }}>
      <p className="soft ad-lead">They choose their own name and password. You can change the role later.</p>
      {make.error && <Note tone="fail" title={make.error.message} />}
      <Roles aria-label="Role" roles={owner ? ['admin', 'member', 'viewer'] : ['member', 'viewer']} value={role} onChange={setRole} />
      <div className="ad-gap" />
    </Sheet>
  );
}

/** The link, as a code to scan and as text, and by email when movo can write. */
export function ShareSheet({ made: first, onClose }: { made: InviteLink; onClose: () => void }) {
  const [made, setMade] = useState(first), out = leaves(made.reach), [email, setEmail] = useState(''), [bad, setBad] = useState(''), door = useDoor().data, toast = useToast(), { invite: i, link } = made, to = email.trim();
  const send = useMutation({ mutationFn: () => api<InviteView>('POST', `/invites/${i.id}/letter`, { email: to }), onSuccess: () => { void queries.invalidateQueries({ queryKey: ['invites'] }); toast('Invite sent'); }, onError: (e) => setBad(problem(e, 'email') ?? "The email can't go out today. Send the link yourself.") });
  const again = useMutation({ mutationFn: () => api<InviteLink>('GET', `/invites/${i.id}/link`), onSuccess: setMade });
  const mail = () => {
    if (!to || send.isPending) return;
    const whole = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(to);
    setBad(whole ? '' : "This isn't a full email address.");
    if (whole) send.mutate();
  };
  const sent = send.data?.sentTo ?? i.sentTo;
  return (
    <Sheet title="Share this link" onClose={onClose}>
      <div className={out ? 'ad-invite' : 'ad-only'}>
        {out && <Qr text={link} />}
        <div>
          <p><b>{`They join as ${ROLE[i.role].a}.`}</b>{`${out ? " Let them scan the code with their phone's camera, or send the link." : ''} It works ${works(i).replace(',', ' and')}.`}</p>
          <p className="ad-link"><Code>{link}</Code></p>
          <Button main={out} icon="copy" onClick={() => void copyText(link).then((done) => toast(done ? 'Link copied' : "This browser didn't copy it. Select it and copy."))}>Copy link</Button>
          {again.error && <Note tone="fail" title={again.error.message} />}
          <ReachNote reach={made.reach} home="The link works on your home network." className="ad-small" onKnown={again.mutate} />
        </div>
      </div>
      {out && door?.email && (sent ? <Note tone="ready" title="Sent">The invite is on its way to {sent}.</Note> : (
        <div className="ad-mail" onKeyDown={(e) => { if (e.key === 'Enter' && e.target instanceof HTMLInputElement) { e.preventDefault(); mail(); } }}>
          <Field label="Or send it by email" value={email} onChange={setEmail} type="email" mode="email" hint="name@example.com" error={bad} />
          <Button icon="send" busy={send.isPending} disabled={!to} onClick={mail}>Send</Button>
        </div>
      ))}
    </Sheet>
  );
}
