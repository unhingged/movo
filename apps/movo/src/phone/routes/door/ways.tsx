import { Group, Row } from '@/kit';
import { Door, useDoor } from '../../door/parts';

export default function Ways() {
  const { to, scan } = useDoor();
  return (
    <Door rows title="Open your invite" text="A new app can't see the invite you had open before. Any of these brings it in.">
      <Group foot="No invite yet? Whoever runs movo at home can make one in a minute.">
        <Row icon="link" title="Press the link again" sub="Go back to the message you got. The page it opens has a button for the app." />
        <Row icon="qr" title="Scan the code" sub="When the invite is on another screen" onPress={() => void scan('invite')} />
        <Row icon="edit" title="Paste the link" sub="The whole link from your message" onPress={() => to('type', 'invite')} />
      </Group>
    </Door>
  );
}
