import { problem } from '../../api/client';
import type { LockedFolder } from '../../api/types';
import { Code, Guide, Note, Sheet, useToast } from '../../kit';
import { useSettingsCall } from './api';
import { End, Ticked } from './pieces';

/** A folder movo can read and not write to. Only somebody at the server can change that, so this says how. */
export default function Locked({ of: f, onClose }: { of: LockedFolder; onClose: () => void }) {
  const toast = useToast(), check = useSettingsCall('POST', '/folders/check', (s) => { if (s.locked.some((x) => x.path === f.path)) return; onClose(); toast('movo can save here now. The subtitles are in place'); });
  return (
    <Sheet title="movo can't save here" onClose={onClose} cancel="Close" main={{ label: check.isPending ? 'Checking' : 'Check again', busy: check.isPending, onClick: () => check.mutate() }}>
      <Ticked of={[{ state: 'ok', text: `movo can read ${f.path}` }, { state: 'bad', text: "movo can't write there", say: "So it can't put subtitles next to a film" }]} />
      {f.inContainer ? (
        <>
          <Guide steps={[
            { title: 'Open docker-compose.yml', text: "It's the file you started movo with." },
            { title: `Find the line with ${f.path}`, text: <>If it ends in <Code>:ro</Code>, take those three signs away. They mean "read only".</> },
            { title: 'Start movo again', copy: [['In a terminal, in the same folder', 'docker compose up -d']] },
          ]} />
          <End>Is there no <Code>:ro</Code>? Then the folder belongs to another user on the server. Give {f.runsAs}, which movo runs as, permission to write to it.</End>
        </>
      ) : <End>The folder belongs to another user on this computer. Give {f.runsAs}, which movo runs as, permission to write to it.</End>}
      {check.isSuccess && <Note tone="need" title="movo still can't write there">Nothing has changed yet. The subtitles wait until it can.</Note>}
      {problem(check.error) && <Note tone="fail" title={problem(check.error)} />}
    </Sheet>
  );
}
