import { useMutation } from '@tanstack/react-query';
import { api, problem } from '../../api/client';
import type { NewsKind, NoteView, ReadNotes } from '../../api/types';
import { ago, Button, Empty, Group, Icon, Load, Note, Page, Poster, Row, type IconName, type Tone } from '../../kit';
import { useNotes, useOpen, when } from './api';
import Mine from './Mine';
import './notify.css';

const KIND: Record<NewsKind, [icon: IconName, tone: Tone]> = {
  asked: ['requests', 'need'], approved: ['check', 'run'], declined: ['close', 'off'], ready: ['play', 'ready'], stuck: ['warn', 'need'], check: ['scan', 'need'],
  question: ['info', 'need'], answer: ['info', 'need'], problem: ['warn', 'need'], joined: ['person', 'off'], system: ['server', 'off'], signIn: ['key', 'off'],
};

const dayOf = (at: string) => {
  const days = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(at).setHours(0, 0, 0, 0)) / 86_400_000);
  return days < 1 ? 'Today' : days === 1 ? 'Yesterday' : 'Earlier';
};

export default function Notes() {
  const notes = useNotes(), [open, setOpen] = useOpen();
  const read = useMutation({ mutationFn: (ids: string[] | null) => api('POST', '/notes/read', { ids } satisfies ReadNotes) });
  return (
    <Page title="Inbox" tools={(
      <>
        {!!notes.data?.unread && <Button icon="check" busy={read.isPending} onClick={() => read.mutate(null)}>Mark all as read</Button>}
        <Button round icon="settings" label="What reaches me" onClick={() => setOpen('mine')} />
      </>
    )}>
      {problem(read.error) && <Note tone="fail" title="They still count as unread">{problem(read.error)}</Note>}
      <Load of={notes}>{({ notes: all }) => (all.length === 0 ? (
        <Empty look="room" icon="bell" title="Nothing yet" action={<Button onClick={() => setOpen('mine')}>What reaches me</Button>}>When something you asked for is ready, or somebody needs you, it shows up here.</Empty>
      ) : ['Today', 'Yesterday', 'Earlier'].map((day) => {
        const some = all.filter((n) => dayOf(n.at) === day);
        return some.length > 0 && <Group key={day} head={day} foot={day === 'Earlier' && all.length === 100 ? 'The last 100 are shown.' : undefined}>{some.map((n) => <Line key={n.id} of={n} onRead={() => { if (!n.read) read.mutate([n.id]); }} />)}</Group>;
      }))}</Load>
      {open === 'mine' && <Mine onClose={() => setOpen(null)} />}
    </Page>
  );
}

function Line({ of: n, onRead }: { of: NoteView; onRead: () => void }) {
  const [icon, tone] = KIND[n.kind], outside = !!n.link && !n.link.startsWith('/');
  const parts = {
    className: n.read ? '' : 'no-new', title: <>{!n.read && <span className="no-dot" role="img" aria-label="Unread" />}{n.text}</>, sub: dayOf(n.at) === 'Today' ? ago(n.at) : when(n.at),
    ...(n.titleId ? { img: <Poster id={n.titleId} title={n.text} size="s" quiet /> } : { icon, tone: n.read ? 'off' as const : tone }),
  };
  if (outside) return <a className={`row ${parts.className}`} href={n.link!} target="_blank" rel="noopener noreferrer" onClick={onRead}><span className={`glyph ${n.read ? '' : tone}`}><Icon name={icon} /></span><span className="body"><b>{parts.title}</b><small>{parts.sub}</small></span><Icon name="open" label="Opens in a new tab" /></a>;
  if (n.link) return <Row {...parts} to={n.link} onClick={onRead} />;
  return n.read ? <Row {...parts} /> : <Row {...parts} onClick={onRead} chevron={false} />;
}
