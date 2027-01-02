import { useMutation, useQuery } from '@tanstack/react-query';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { View } from 'react-native';
import { problem } from '@/api/client';
import { askForNewPassword, door } from '@/api/door';
import { useSession } from '@/api/session';
import { Button, Group, Row, Sheet, useBeside, WrongHere } from '@/kit';
import { haptic, useLarge } from '@/look';

/** A sheet for whoever waits for an email that doesn't come. who: it was sent already, to this name. */
export default function NoMail() {
  const { who } = useLocalSearchParams<{ who?: string }>(), { base } = useSession(), router = useRouter(), large = useLarge(), half = large ? undefined : { flex: 1 }, [said, put] = useBeside(), jellyfin = useQuery({ queryKey: ['session', base], queryFn: door, retry: false }).data?.jellyfin;
  const again = useMutation({ mutationFn: () => askForNewPassword(who!), onSuccess: () => { haptic.done(); put('On its way again'); }, onError: haptic.wrong });
  return (
    <Sheet title="No email from movo" cancel="Done">
      <Group>
        <Row icon="clock" title="It can take a minute" sub="Look in spam too" />
        {jellyfin && <Row icon="play" title="You joined with Jellyfin" sub="movo doesn't have your password. It's changed in Jellyfin." />}
        <Row icon="mail" title="Your account has no email address" sub="Ask whoever runs movo for a code. They make it in movo." />
      </Group>
      <View style={{ flexDirection: large ? 'column' : 'row', gap: 10, marginBottom: 12 }}>
        {who && <Button big icon={said ? 'check' : undefined} busy={again.isPending} style={half} onPress={() => again.mutate()}>{said || 'Send it again'}</Button>}
        <Button big style={half} onPress={() => { router.back(); router.push({ pathname: '/door/code', params: {} }); }}>I have a code</Button>
      </View>
      <WrongHere wrong={problem(again.error)} center style={{ marginBottom: 12 }} />
    </Sheet>
  );
}
