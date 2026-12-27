import type { ReactNode } from 'react';
import { useNavigate } from 'react-router';
import type { Computer } from '../../api/types';
import { Button, CopyLine, Face, Group, Load, Row, Sheet } from '../../kit';
import { boss, useDoor } from './api';

const menu = (where: string) => <>On the computer that runs movo, open the movo menu {where} and choose <b>New password for the owner</b>. Or run this there.</>;
const HOW: Record<Computer, ReactNode> = { docker: 'Run this on the server. It shows a code for a new password.', windows: menu('next to the clock'), mac: menu('at the top of the screen'), linux: 'Run this on the computer that runs movo. It shows a code for a new password.' };

/** movo can't send email, so somebody has to help. Also for the owner, who has nobody to ask. */
export function AskSheet({ onClose }: { onClose: () => void }) {
  const door = useDoor(), navigate = useNavigate();
  return (
    <Sheet title="Forgot the password" cancel="Close" onClose={onClose}>
      <p className="me-text">movo can't send email here, so somebody gives you a link. With it you choose a new password.</p>
      <Load of={door}>{(d) => (
        <>
          <Group head="Ask in person" foot="If you sign in with Jellyfin, the password is changed there.">{d.helpers.map((p) => <Row key={p.id} img={<Face of={p} />} title={p.name} sub="Can make a link for you, in movo's settings" />)}</Group>
          <div className="acts me-havelink"><Button icon="key" onClick={() => { onClose(); void navigate('/forgot', { state: { code: true } }); }}>I have a code</Button></div>
          <section className="group">
            <h2>You run movo yourself?</h2>
            <p className="foot no-own">{HOW[d.on ?? 'linux']}</p>
            <CopyLine label={`New password for ${boss(d)}`} value={`${d.on === 'docker' ? 'docker exec movo ' : ''}movo new-password owner`} />
          </section>
        </>
      )}</Load>
    </Sheet>
  );
}
