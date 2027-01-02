import * as Clipboard from 'expo-clipboard';
import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { AddressProblem, atHome, read } from '@/api/address';
import { isMovo } from '@/api/door';
import { goTo } from '@/api/move';
import { keepTvLink } from '@/api/tv-link';
import { Button, Field } from '@/kit';
import { NOUN } from '@/lost/about';
import { useBesideCovers } from '../../door/Covers';
import { Door, useDoor, type Kind } from '../../door/parts';

/** The address of movo, or the whole link of an invite. */
export default function Type() {
  const { kind = 'sign', nocam } = useLocalSearchParams<{ kind?: Kind; nocam?: string }>(), { to, hello } = useDoor(), beside = useBesideCovers(), [text, setText] = useState(''), [error, setError] = useState<string>(), [busy, setBusy] = useState(false), invite = kind === 'invite';
  const go = async (typed = text) => {
    if (busy || !typed.trim()) return;
    try {
      const place = read(typed);
      if (invite && !place.invite) { setError('This link is not whole. It has /join/ in it, and a long part behind #. Copy it again from the message.'); return; }
      setBusy(true); setError(undefined);
      const me = await isMovo(place.base), host = new URL(place.base).hostname;
      if (!me) { setError(/\.ts\.net$/i.test(host) ? `No answer there. It has to be turned on at home, and this ${NOUN} needs the Tailscale app for it.` : atHome(host) ? `No answer there. Check the numbers, and that this ${NOUN} is on the same Wi-Fi.` : "No answer there. An outside address only works after it's turned on at home."); return; }
      if (!me.setupDone) { setError('movo is there, but nobody has set it up yet. Do that first, in a browser at this address.'); return; }
      await goTo(place.base);
      if (place.tv) keepTvLink({ code: place.tv, base: place.base });
      if (place.invite) hello(place.invite); else to('sign-in');
    } catch (e) { setError(e instanceof AddressProblem ? e.message : "This doesn't look like an address."); } finally { setBusy(false); }
  };
  return (
    <Door title={invite ? 'Paste your invite' : 'Where is movo?'} text={`${nocam ? 'The camera stays off, and this does the same. ' : ''}${invite ? 'The whole link from the message you got.' : 'On a computer where movo is open, look at the address bar.'}`}
      foot={<Button main big wide busy={busy} disabled={!text.trim()} onPress={() => void go()}>{busy ? 'Looking' : 'Continue'}</Button>}
      links={invite && <Button icon="copy" big={beside} wide={beside} onPress={() => void Clipboard.getStringAsync().then((t) => { setText(t); void go(t); })}>Paste</Button>}>
      <Field first={!invite} label={invite ? 'Link' : 'Address'} value={text} onChange={(t) => { setText(t); setError(undefined); }} hint={invite ? 'http://192.168.1.20:6686/join/…' : '192.168.1.20:6686'} auto="address" go="go" onGo={() => void go()} error={error} />
    </Door>
  );
}
