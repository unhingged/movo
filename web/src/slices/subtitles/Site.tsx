import { problem } from '../../api/client';
import type { SubtitleSettings } from '../../api/types';
import { Button, Group, Note, Row, Sheet, useAsk, useToast } from '../../kit';
import { useSettingsCall } from './api';
import { Credit } from './pieces';
import { goesOn, SERVICE } from './words';

/** How much of the day is left, and the account behind it. */
export function Site({ of: s, onAgain, onClose }: { of: SubtitleSettings; onAgain: () => void; onClose: () => void }) {
  const ask = useAsk(), toast = useToast(), back = useSettingsCall('POST', '/site/undo'), n = s.service === 'usedUp' ? 0 : Math.max(0, s.most - s.used);
  const off = useSettingsCall('DELETE', '/site', () => { onClose(); toast(`${SERVICE} is disconnected`, () => back.mutate()); });
  const stop = async () => { if (await ask({ title: `Disconnect ${SERVICE}?`, text: 'Subtitles that are here stay. movo stops looking for new ones.', ok: 'Disconnect', danger: true })) off.mutate(); };
  return (
    <Sheet size="s" title={SERVICE} onClose={onClose}>
      {problem(off.error) && <Note tone="fail" title={problem(off.error)} />}
      {s.most > 0 && <div className="sb-meter"><b>{n ? `${n} left today` : 'None left today'}</b><span className={`ad-meter ${n ? '' : 'off'}`}><i style={{ width: `${Math.min(100, Math.round((s.used / s.most) * 100))}%` }} /></span><p>{n ? `${s.used} of ${s.most} are used. movo counts along and never asks for more.` : `All ${s.most} are used. ${goesOn(s.goesOnAt)}.`}</p></div>}
      <Group>
        <Row icon="person" title="Signed in as" sub={s.user} />
        <Row icon="key" title="Sign in again"  sub={s.keyFixed ? 'With another account, or after a new password' : 'With another account, password or key'} onClick={onAgain} />
      </Group>
      <div className="acts sb-acts"><Button danger busy={off.isPending} onClick={() => void stop()}>Disconnect</Button></div>
      <Credit of={s.credit} />
    </Sheet>
  );
}
