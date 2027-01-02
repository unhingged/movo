import { useState } from 'react';
import { View } from 'react-native';
import { short } from '@/api/address';
import { goTo } from '@/api/move';
import { useEnded } from '@/api/ended';
import { useSession } from '@/api/session';
import { Button, Note } from '@/kit';
import { Again } from '@/lost/Again';
import { T } from '@/look';
import { NOUN } from '@/lost/about';
import { Faint, Reel, useBesideCovers } from '../../door/Covers';
import { Door, farewell, Low, Title, useDoor } from '../../door/parts';

/** From the lower end of the covers to the edge of the screen. */
const UNDER = 326;

/** The first thing in a new app, and what is left after signing out. */
export default function First() {
  const { base, homes } = useSession(), { to } = useDoor(), beside = useBesideCovers(), over = useEnded();
  const [gone] = useState(() => { const was = farewell.gone; farewell.gone = false; return was; });
  if (over) return <Again onSignIn={() => to('sign-in')} />;
  const title = base ? 'Welcome back to movo' : 'Movies and series, asked for at home', text = base ? `You're signed out on this ${NOUN}. It still knows where movo is.` : "movo runs on a computer in somebody's home. You need an account there, and an invite makes one.";
  const said = gone && <View style={{ marginBottom: beside ? 0 : -8 }}><Note tone="ready" title="Your account is deleted">Everything about you is off the server. You can join again with a new invite.</Note></View>;
  const first = base ? <Button main big wide onPress={() => to('sign-in')}>Sign in</Button> : <Button main big wide onPress={() => to('ways', 'invite')}>I have an invite</Button>;
  const others = <>{base ? <Button big wide onPress={() => to('ways', 'invite')}>I have an invite</Button> : <Button big wide onPress={() => to('find')}>I have an account</Button>}{homes.map((h) => <Button key={h.base} big wide plain onPress={() => void goTo(h.base)}>{`Go to ${h.name ?? short(h.base)}`}</Button>)}</>;
  if (beside) return <Door above={said} title={title} text={text} foot={first} more={others} />;
  return (
    <Low under={UNDER + homes.length * 60} covers={(high) => <Reel high={high} />} low={<Faint />}>
      {said}
      <Title>{title}</Title>
      <T tone="label2" style={{ marginTop: 8, marginBottom: 12 }}>{text}</T>
      <View style={{ gap: 10 }}>{first}{others}</View>
    </Low>
  );
}
