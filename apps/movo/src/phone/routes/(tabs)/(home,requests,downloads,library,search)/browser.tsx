import { useQuery } from '@tanstack/react-query';
import { View } from 'react-native';
import { api, runs, useMe, usePerson } from '@/api/client';
import { useSession } from '@/api/session';
import type { ServerView } from '@/api/types';
import { CopyButton, Group, Page, Row } from '@/kit';
import { CORNER, Icon, T, useColours, type IconName } from '@/look';
import { PLAIN } from '@/phone/look';

const THERE: [string, [IconName, string, string][]][] = [
  ['Things you set once', [
    ['folder', 'Folders and file names', 'You pick them on the disks of your server.'],
    ['download', 'Download app and Jellyfin', 'Their addresses and passwords are on that computer.'],
    ['cookie', 'Sites that only take a cookie', "A phone's browser doesn't show cookies."],
    ['gauge', 'Quality and languages', 'One change counts for everything that comes later.'],
  ]],
  ['Things that can lock somebody out', [
    ['globe', 'From outside, email and notifications', 'A wrong address, and nobody reaches movo.'],
    ['refresh', 'Updates and backups', 'movo restarts, and a backup is a file for your computer.'],
    ['key', 'Making somebody else the owner', 'Only they can give it back.'],
  ]],
];

/** What stays in the browser, and why. */
export default function Browser() {
  const c = useColours(), me = usePerson(), { base } = useSession(), server = useQuery({ queryKey: ['settings', 'server'], queryFn: () => api<ServerView>('GET', '/server'), enabled: runs(useMe().data?.person) }).data;
  // The address this phone uses works on a computer in the same place, too
  const address = base ?? server?.home ?? '', plain = address.replace(/^https?:\/\//, '');
  return (
    <Page title="In the browser" large>
      <T style={{ marginHorizontal: 4, marginBottom: 20, lineHeight: 24 }}>You set movo up once, with a keyboard and a second window next to you. The phone is for what comes after.</T>
      <View style={{ borderRadius: CORNER.card(24), backgroundColor: c.card, paddingHorizontal: 18, paddingTop: 22, paddingBottom: 18, gap: 4, alignItems: 'center', marginBottom: 28 }}>
        <View style={{ marginBottom: 6 }}><Icon name="mac" size={34} tone="label2" /></View>
        <T kind="name" center selectable accessibilityRole="text" style={[PLAIN, { fontSize: 20, lineHeight: 26 }]}>{plain}</T>
        <T kind="small" tone="label2" center>{`Open this on a computer${server && !server.outside ? ' at home' : ''} and sign in as ${me.name}.`}</T>
        <CopyButton label="Copy the address" text={address} style={{ marginTop: 12, alignSelf: 'center' }} />
      </View>
      {THERE.map(([head, l]) => <Group key={head} head={head}>{l.map(([icon, title, sub]) => <Row key={title} icon={icon} title={title} sub={sub} />)}</Group>)}
    </Page>
  );
}
