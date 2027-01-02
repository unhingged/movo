import { ApiProblem } from '@/api/client';
import { signIn } from '@/api/door';
import { useState } from 'react';
import { View } from 'react-native';
import { openSheet } from '../stage/Sheet';
import { Sign } from '../stage/Sign';
import { pt } from '../stage/pt';
import { Forgot } from './Forgot';
import { Box, Form } from './Form';
import { Quiet, Top } from './Top';
import { Err } from './parts';
import type { Way } from './way';

/** Name and password, for whoever has no phone at hand. */
export function Password({ way }: { way: Way }) {
  const [on, setOn] = useState<'who' | 'pw'>('who'), [who, setWho] = useState(''), [pw, setPw] = useState(''), [busy, setBusy] = useState(false), [error, setError] = useState<string>(), [bad, setBad] = useState(0), [stop, setStop] = useState(false);
  const type = (set: (t: string) => void) => (t: string) => { set(t); setError(undefined); setStop(false); }, ready = !!who.trim() && !!pw && !stop;
  const go = async () => {
    if (busy || !ready) return;
    setBusy(true); setError(undefined);
    try { way.yes(await signIn(who.trim(), pw)); } catch (e) {
      const n = bad + 1, wrong = e instanceof ApiProblem && e.code === 'wrong';
      setError(wrong && n > 1 ? 'Still not right. You can choose a new password on your phone or in a browser.' : e instanceof ApiProblem ? e.message : 'Something went wrong on this screen.');
      if (e instanceof ApiProblem && e.code !== 'offline') { setPw(''); setBad(n); setStop(!wrong); }
      setBusy(false);
    }
  };
  return (
    <Form field={on} text={on === 'who' ? who : pw} onText={type(on === 'who' ? setWho : setPw)} fresh={bad} go={on === 'who' ? { label: 'Next', ready: !!who.trim(), press: () => setOn('pw') } : { label: busy ? 'Signing in' : 'Sign in', ready, busy, press: () => void go() }}
      above={[{ line: [{ id: 'who', x: 0.05, w: 0.4375 }, { id: 'pw', x: 0.5125, w: 0.4375 }], bottom: 248 }, { line: error ? [] : [{ id: 'forgot', x: 0.05, w: 0.19 }], bottom: 304 }]}>
      <Top over={way.name} head="Sign in" lead="Use the name and password you have in movo.">
        <View style={{ flexDirection: 'row', gap: pt(24), marginTop: pt(20) }}>
          <Box field="who" text={who} onText={type(setWho)} on={on === 'who'} onPick={() => setOn('who')} onDone={() => setOn('pw')} />
          <Box field="pw" text={pw} onText={type(setPw)} on={on === 'pw'} wrong={!!error} onPick={() => setOn('pw')} onDone={() => (who.trim() ? void go() : setOn('who'))} />
        </View>
        {error ? <Err>{error}</Err> : <Quiet id="forgot" onPress={() => openSheet(() => <Forgot />)}>Forgot the password</Quiet>}
      </Top>
    </Form>
  );
}
