import { AddressProblem, read } from '@/api/address';
import { isMovo } from '@/api/door';
import { useState } from 'react';
import { View } from 'react-native';
import { pt } from '../stage/pt';
import { Box, Form } from './Form';
import { Quiet, Top } from './Top';
import { homeAt } from './homes';
import { Err } from './parts';
import type { Way } from './way';

/** Where movo is, when it can't be found. */
export function Address({ way }: { way: Way }) {
  const [text, setText] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string>(), [fresh, begin] = useState(0), type = (t: string) => { setText(t); setError(undefined); };
  const go = async () => {
    if (busy || !text.trim()) return;
    setBusy(true); setError(undefined);
    try {
      const { base } = read(text), me = await isMovo(base), home = me?.setupDone ? await homeAt(base) : null;
      if (home) { way.pick(home, { replace: true }); return; }
      setError(me ? 'movo is there, but nobody has set it up yet. Do that first, in a browser at this address.' : 'No answer there. Check the numbers, and that this TV is on the same Wi-Fi.');
    } catch (e) { setError(e instanceof AddressProblem ? e.message : "This doesn't look like an address. It looks like 192.168.1.20:6686."); }
    setBusy(false);
  };
  return (
    <Form field="addr" text={text} onText={type} fresh={fresh} go={{ label: busy ? 'Looking' : 'Continue', ready: !!text.trim(), busy, press: () => void go() }} above={[{ line: [{ id: 'addr', x: 0.05, w: 0.9 }], bottom: 216 }, { line: error || text ? [] : [{ id: 'quick', x: 0.05, w: 0.13 }], bottom: 272 }]}>
      <Top head="Where is movo?" lead="On a computer where movo is open, look at the address bar.">
        <View style={{ flexDirection: 'row', marginTop: pt(20) }}><Box field="addr" text={text} onText={type} on wrong={!!error} hint="192.168.1.20:6686" onDone={() => void go()} /></View>
        {error ? <Err>{error}</Err> : !text && <Quiet id="quick" label="Begin with 192.168." onPress={() => { type('192.168.'); begin((n) => n + 1); }}>192.168.</Quiet>}
      </Top>
    </Form>
  );
}
