import { door } from '@/api/door';
import { useQuery } from '@tanstack/react-query';
import { Sheet } from '../stage/Sheet';
import { W } from '../stage/W';
import { Group, Row } from '../stage/lists';
import { pt } from '../stage/pt';

/** A new password is chosen on a phone or in a browser. */
export function Forgot() {
  const mail = useQuery({ queryKey: ['session', 'door'], queryFn: door, retry: false }).data?.email;
  return (
    <Sheet title="Forgot the password" reads>
      <W size={17} high={24} style={{ marginHorizontal: pt(4), marginBottom: pt(18) }}>Choose a new one on your phone or in a browser. There it says Forgot the password too.</W>
      <Group>
        {mail ? <Row icon="mail" title="movo sends you an email" sub="With a link and a code" /> : <Row icon="person" title="Ask whoever runs movo for a code" sub="They make it in movo and give it to you" />}
        <Row icon="phone" title="Still signed in on your phone?" sub="Then you don't need the password here. Use the picture and the code." />
      </Group>
    </Sheet>
  );
}
