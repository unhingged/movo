import { useEffect } from 'react';
import { InTheDark, Tinted, type Colours } from '@/look';
import { Edges } from './Edges';
import { Screen } from './Screen';
import { stage, useStage } from './stage';

/** What lies on a film is lighter than on a dark page. */
const OVER_A_FILM: Partial<Colours> = { card: '#1b1c20', raise: '#26282d', label2: '#c3c7cf', label3: '#969ba5', sep: 'rgba(255,255,255,.12)', fill: 'rgba(150,156,170,.24)', fill2: 'rgba(170,176,190,.36)', key: '#ffffff', key2: '#ffffff' };

/** Once, over all pages: the film that plays, large or in its small window. Whoever signs out or goes to another home takes this with them, and the film ends. */
export function Host() {
  const show = useStage();
  useEffect(() => () => stage.close(), []);
  if (!show) return null;
  return <InTheDark><Tinted by={OVER_A_FILM}><Edges><Screen key={show.n} first={show.first} name={show.name} /></Edges></Tinted></InTheDark>;
}
