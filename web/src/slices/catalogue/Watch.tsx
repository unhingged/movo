import type { ReactNode } from 'react';
import { runs, usePerson } from '../../api/me';
import type { TitleCard } from '../../api/types';
import { Button, Slot } from '../../kit';
import { WatchButton } from '../play/Parts';
import { useAsked } from './api';
import { here as isHere } from './pieces';

/** Watching it comes first when it is here, then what else there is. */
export const Watch = ({ of: t, here, children }: { of: TitleCard; here: boolean; children: ReactNode }) => <div className="acts">{here && <WatchButton of={t} />}{children}</div>;

/** What else can be done with it, away from its own page. "Read more" is the main button when there is no other: for a viewer, and for whoever waits for their own request already. */
export function Act({ of: t }: { of: TitleCard }) {
  const me = usePerson(), { data: a, isPending } = useAsked(t.id, false), main = !isHere(t) && !!a && (!a.mayAsk || (!!a.request && a.mine && !runs(me))), to = `/title/${t.id}`;
  if (isPending) return null;
  return <>{main && <Button main to={to}>Read more</Button>}<Slot key={t.id} name="title-action" titleId={t.id} />{!main && <Button round icon="info" label="Read more" to={to} />}</>;
}
