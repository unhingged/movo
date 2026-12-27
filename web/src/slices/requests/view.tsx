import { useNavigate } from 'react-router';
import type { OfferView, RequestPage } from '../../api/types';
import { Button, Code, list, useAsk } from '../../kit';
import { leave, type useDo, useUndoable } from './api';
import { on, onItsWay } from './words';

export type SheetName = 'decline' | 'releases' | 'link' | 'file' | 'ask';
/** What the parts of this page share: the answer of the server, who looks at it, and the release somebody is trying out. */
export interface View {
  p: RequestPage;
  admin: boolean;
  me: string;
  /** Choices can be made now, and the panel beside them says what they get. */
  open: boolean;
  /** movo's choice, or the one it has. */
  now: OfferView | null;
  /** Another one that somebody pressed. */
  pick: OfferView | null;
  choose: (o: OfferView | null) => void;
  /** The choice that was changed last. When nothing fits, giving that one up is offered first. */
  last?: string;
  changed: (what: string) => void;
  sheet: (name: SheetName) => void;
  act: ReturnType<typeof useDo>;
  /** Presses a button on the server, says what happened and offers to take it back. */
  run: (act: string, said?: string, body?: unknown) => void;
}

export function Cancel({ p, admin, me, act }: View) {
  const ask = useAsk(), go = useNavigate(), undoable = useUndoable(), r = p.request, others = r.by.filter((x) => x.id !== me).map((x) => x.name), shared = !admin && others.length > 0;
  if (!p.mayCancel) return null;
  const press = async () => {
    if (!await ask(shared ? { title: `Leave the request for ${r.titleName}?`, text: `It goes on for ${list(others)}.`, ok: 'Leave it', danger: true }
      : { title: `Cancel ${r.titleName}?`, text: onItsWay(r.state) ? 'movo stops looking for it and removes the unfinished download.' : 'You can ask for it again later.', ok: 'Cancel request', danger: true })) return;
    leave(r.id);
    act.mutate({ act: 'cancel', done: () => { void go(admin ? '/requests' : '/mine', { replace: true }); undoable(shared ? `You left the request for ${r.titleName}` : `${r.titleName} cancelled`, r.id); } }, { onError: () => leave('') });
  };
  return <Button danger busy={act.isPending && act.variables.act === 'cancel'} onClick={() => void press()}>{admin ? 'Cancel request' : 'Take it back'}</Button>;
}

/** Where it goes, or where it is. */
export const Place = ({ path }: { path: string }) => <small className="rq-break"><Code>{path}</Code></small>;
export const comesText = (p: RequestPage) => p.comes && `It comes out ${on(p.comes)}. movo gets it then.`;
