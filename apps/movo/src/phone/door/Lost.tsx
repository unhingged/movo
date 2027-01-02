import { useEffect, useRef, useState } from 'react';
import { near, short } from '@/api/address';
import { isMovo } from '@/api/door';
import { Button, Group, Row } from '@/kit';
import { NOUN } from '@/lost/about';
import { useWay } from '@/api/reach';
import { haptic } from '@/look';
import { Door, useDoor, type Kind } from './parts';

/** movo was asked and said nothing. When the phone comes to a Wi-Fi, it asks by itself. */
export function Lost({ base, by, kind, onBack }: { base: string; /** Who invited them, when that is known */ by?: string | null; kind?: Kind; onBack: () => void }) {
  const { to } = useDoor(), { net } = useWay(), [busy, setBusy] = useState(false), [again, setAgain] = useState(false), before = useRef(net), away = net === 'cell' && near(base);
  const go = async () => {
    if (busy) return;
    setBusy(true);
    const there = await isMovo(base);
    setBusy(false);
    if (there) { haptic.done(); onBack(); } else { haptic.wrong(); setAgain(true); }
  };
  useEffect(() => { if (before.current !== net && net === 'other') void go(); before.current = net; }, [net]);
  const more = again ? " It still can't be reached." : '';
  return (
    <Door rows sign="wifioff" tone="need" title="No answer from home" text={`${away ? `This ${NOUN} is on the mobile network, and ${short(base)} only works at home or through a VPN.` : `movo asked ${short(base)} and heard nothing.`}${more}`}
      foot={<Button main big wide busy={busy} onPress={() => void go()}>{busy ? 'Trying' : 'Try again'}</Button>} more={away ? undefined : <Button big wide onPress={() => to('type', kind)}>Type another address</Button>}>
      {away ? (
        <Group>
          <Row icon="home" title="When you're there" sub="Join the Wi-Fi. movo goes on from here." />
          <Row icon="globe" title="From anywhere else" sub={`Ask ${by ?? 'whoever runs movo'} for the outside address. It starts with https://`} onPress={() => to('type', kind)} />
        </Group>
      ) : (
        <Group>
          <Row icon="wifi" title="Is it the same Wi-Fi?" sub="A guest network often keeps devices apart" />
          <Row icon="server" title="Is the computer on?" sub={`movo only answers while it runs. ${by ? `Ask ${by}` : 'Ask whoever runs movo'}.`} />
        </Group>
      )}
    </Door>
  );
}
