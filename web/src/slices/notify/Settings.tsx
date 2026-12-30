import { usePerson } from '../../api/me';
import { Group, Page, Row } from '../../kit';
import { settingsRows } from '../../slices';

const nothing = () => '', always = () => true, plain = () => undefined;

export default function Settings() {
  // The list never changes for one person, so these hooks always run in the same order
  const rows = settingsRows(usePerson().role).map((r) => ({ ...r, shown: (r.useShown ?? always)(), now: (r.sub ?? nothing)(), tone: (r.useTone ?? plain)() })).filter((r) => r.shown), groups = [...new Set(ORDER.concat(rows.map((r) => r.group)))];
  return (
    <Page title="Settings">
      {groups.map((g) => ({ g, own: rows.filter((r) => r.group === g) })).filter(({ own }) => own.length).map(({ g, own }) => <Group key={g} head={g}>{own.map((r) => <Row key={r.path} icon={r.icon} tone={r.tone} title={r.label} sub={r.now} to={r.path} />)}</Group>)}
    </Page>
  );
}

const ORDER = ['Library', 'Watching and downloading', 'This server'];
