import { useAccount } from '@/api/people';
import { Load, Page } from '@/kit';
import { T } from '@/look';
import { Devices } from '@/phone/parts/Devices';

/** Everywhere this person is signed in, the newest first. */
export default function AllDevices() {
  const account = useAccount();
  return (
    <Page title="Devices" large onRefresh={account.refetch}>
      <Load of={account}>{({ devices }) => <>
        <T tone="label2" style={{ marginHorizontal: 4, marginBottom: 16 }}>You are signed in on these. Sign out the ones you don't know, then choose a new password.</T>
        <Devices mine may path="/account/devices" devices={[...devices].sort((a, b) => Number(b.here) - Number(a.here) || Date.parse(b.seenAt) - Date.parse(a.seenAt))} />
      </>}</Load>
    </Page>
  );
}
