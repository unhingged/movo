import { useRouter } from 'expo-router';
import { useContext } from 'react';
import { View } from 'react-native';
import { usePerson } from '@/api/client';
import { useNotes } from '@/api/notes';
import { Face, Press, RIM, Tool } from '@/kit';
import { DROID } from '@/kit/Droid';
import { Side, SIZE } from '@/look';

/** At the top right of every tab: the inbox, with a dot when something is new, and your account. <Page tools={<Top />}>. On a tablet the account is at the end of the side list. */
export function Top() {
  const router = useRouter(), me = usePerson(), unread = !!useNotes().data?.unread, beside = useContext(Side) > 0, hit = DROID ? 48 : SIZE.hit;
  if (beside) return null;
  return (
    <>
      <Tool rim="left" icon="bell" label="Inbox" dot={unread} onPress={() => router.push('/inbox')} />
      <Press label="Your account" onPress={() => router.push('/account')} round={hit / 2} slop={DROID ? undefined : RIM.right} style={{ width: hit, height: hit }}>
        <View style={{ width: hit, height: hit, alignItems: 'center', justifyContent: 'center' }}><Face of={me} size={DROID ? 34 : 30} /></View>
      </Press>
    </>
  );
}
