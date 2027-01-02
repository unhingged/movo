import { problem } from '@/api/client';
import { useSession } from '@/api/session';
import { W } from '../stage/W';
import { pt } from '../stage/pt';
import { Card } from './Card';
import { silent, useCode } from './useCode';
import { Acts, Come, Go, Head, Lead, Left, Over, Steps, Strong } from './parts';
import type { Way } from './way';

/** The way without typing: a picture for the phone's camera and a code, and the phone says yes. It works for ten minutes. */
export function Code({ way }: { way: Way }) {
  const { base } = useSession(), { code, error, late, minutes, again } = useCode(base, way.yes);
  return (
    <>
      <Left key={late ? 'late' : error ? 'error' : 'code'}>
        <Come><Over>{way.name}</Over></Come>
        <Come i={1}><Head>{late ? 'This code is over' : error ? (silent(error) ? "movo doesn't answer" : 'No code right now') : 'Sign in with your phone'}</Head></Come>
        {late || !!error ? <Come i={2}><Lead>{late ? 'A code works for ten minutes, so nobody can use an old\u00a0one.' : problem(error) ?? ''}</Lead></Come> : <Come i={2}><Steps>{["Point your phone's camera at the picture.", 'Press *Let it in* on the phone.']}</Steps><W size={16} high={23} tone="label2" style={{ marginTop: pt(20) }}><Strong weight="600">{'Or open movo on the phone, press your account, then *Let a TV in*, and type the code.'}</Strong></W></Come>}
        <Come i={3}><Acts>{(late || !!error) && <Go main first onPress={again}>{late ? 'Show a new code' : 'Try again'}</Go>}<Go first={!late && !error} onPress={() => way.go('name')}>Use name and password</Go></Acts></Come>
      </Left>
      <Card code={code?.code ?? ''} link={`${base}/tv?code=${code?.code ?? ''}`} late={late || !!error} says={late ? 'Not valid any more' : code ? `Works for ${minutes} more ${minutes === 1 ? 'minute' : 'minutes'}` : ''} />
    </>
  );
}
