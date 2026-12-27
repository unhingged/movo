import { useQuery } from '@tanstack/react-query';
import { api } from '../../api/client';
import type { MovoAddress } from '../../api/types';
import { Group, Load, Row, Sheet } from '../../kit';
import { Qr } from './Invite';
import { leaves, ReachNote } from './Reach';

/** The code holds movo's address and nothing else. */
export function PhoneSheet({ onClose }: { onClose: () => void }) {
  const place = useQuery({ queryKey: ['settings', 'address'], queryFn: () => api<MovoAddress>('GET', '/account/address') });
  return (
    <Sheet title="Sign in on your phone" onClose={onClose}>
      <Load of={place}>{({ address, reach }) => (!leaves(reach) ? <ReachNote reach={reach} /> : (
        <>
          <div className="do-share"><Qr text={address} /><p>Point the phone's camera at this code. movo opens in its browser.</p></div>
          <Group><Row icon="globe" title="Or type this address" sub={address.replace(/^https?:\/\//, '')} /></Group>
          <p className="soft">The code only holds the address. You still type your name and password. {reach === 'anywhere' ? 'It works from anywhere.' : 'The phone has to be on the same Wi-Fi.'}</p>
        </>
      ))}</Load>
    </Sheet>
  );
}
