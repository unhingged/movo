import { lastMe, queries, runs } from '@/api/client';
import { useSession } from '@/api/session';
import type { MyNews } from '@/api/types';
import { short } from '@/api/address';
import { Group, Row, Sheet } from '@/kit';
import { T } from '@/look';

/** How movo can be reached away from home. It also opens when nothing answers, so it asks for nothing. */
export default function Outside() {
  const { base, role } = useSession(), me = lastMe()?.person, run = me ? runs(me) : role === 'owner' || role === 'admin', owner = queries.getQueryData<MyNews>(['notify', 'mine'])?.owner ?? 'Whoever runs movo';
  return (
    <Sheet title="Use movo from anywhere" cancel="Close">
      <T style={{ marginHorizontal: 4, marginBottom: 16 }}>movo runs at home, so somebody has to open a safe way in first.</T>
      <Group foot={run ? `Set it up in a browser: ${short(base ?? '')}, Server, From outside.` : `${owner} can turn this on in movo's settings, in a browser. After that, tap Try again here.`}>
        <Row icon="shield" title="Private network" sub="An app such as Tailscale connects your phone to home. Nothing is open to the internet." />
        <Row icon="globe" title="Own web address" sub="movo gets an address with a lock, behind a proxy. More to set up and to look after." />
      </Group>
    </Sheet>
  );
}
