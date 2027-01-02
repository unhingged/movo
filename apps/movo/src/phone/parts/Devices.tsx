import { useMutation } from '@tanstack/react-query';
import { problem } from '@/api/client';
import { inUse, low, signDeviceBack, signDeviceOut } from '@/api/people';
import type { SignedInDevice } from '@/api/types';
import { ask, Button, Group, Note, Row, short, toast } from '@/kit';
import { DEVICE } from '@/api/device';
import { ago, haptic, type IconName } from '@/look';
import { leaves } from '@/phone/find/left';

const icon = (name: string): IconName => (/\bTV\b/i.test(name) ? 'tv' : /iPad|tablet/i.test(name) ? 'tablet' : /iPhone|phone|Android/i.test(name) ? 'phone' : 'mac');
const THIS = DEVICE.tablet ? 'tablet' : 'phone';
/** Asks first: without the password there is no way back in. */
export async function leaveHere(jellyfin?: boolean) {
  if (await ask({ title: `Sign out on this ${THIS}?`, text: `You need your ${jellyfin ? 'Jellyfin ' : ''}password to come back.`, ok: 'Sign out' })) { haptic.done(); await leaves(); }
}

/** Where somebody is signed in. path is where one of them is signed out, and Undo brings it back for two minutes. mine: this phone is among them. */
export function Devices({ head, devices, path, may, mine }: { head?: string; devices: SignedInDevice[]; path: `/${string}`; may: boolean; mine?: boolean }) {
  const back = useMutation({ mutationFn: (d: SignedInDevice) => signDeviceBack(path, d.id) });
  const out = useMutation({ mutationFn: (d: SignedInDevice) => signDeviceOut(path, d.id), onSuccess: (_, d) => { haptic.done(); toast(`${short(d.name)} is signed out`, () => back.mutateAsync(d)); } });
  return (
    <>
      {problem(out.error) && <Note tone="fail" title={problem(out.error)!} />}
      <Group head={head}>
        {devices.length === 0 && <Row icon="phone" title="Not signed in anywhere" />}
        {devices.map((d) => <Row key={d.id} icon={icon(d.name)} title={d.name} sub={d.here && mine ? `This ${THIS}` : inUse(d) ? 'In use now' : mine ? `Last used ${low(d.seenAt)}` : ago(d.seenAt)}
          trail={may && !(d.here && mine) ? <Button label={`Sign out ${d.name}`} busy={out.isPending && out.variables.id === d.id} onPress={() => out.mutate(d)}>Sign out</Button> : undefined} />)}
      </Group>
    </>
  );
}
