import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import { runs, usePerson } from '../../api/me';
import { Button, list, Note, useToast } from '../../kit';
import { again, useTitleAsk, useWrong } from './api';
import { Better } from './TitleWrong';
import { WRONG } from './words';

/** What has to be known about a title before anything else: a no, or that something is wrong with it. */
export default function TitleSaid({ titleId }: { titleId: string }) {
  const t = useTitleAsk(titleId, true).data, w = useWrong(titleId).data, admin = runs(usePerson()), toast = useToast(), [open, setOpen] = useState(false), at = `/wrong/${encodeURIComponent(titleId)}` as const;
  const fine = useMutation({ mutationFn: () => api('POST', `${at}/fine`), onSuccess: () => { void again(); toast('Marked as fine', () => void api('POST', `${at}/not-fine`).then(again)); } });
  const here = !!w?.here, first = admin && here ? w.reports[0] : undefined;
  return (
    <>
      {t?.wasDeclined && !here && <Note tone="fail" title="This was declined">{t.declinedBecause ? `${t.boss} wrote: ${t.declinedBecause}` : `No reason was given. ${t.boss} can tell you more.`}</Note>}
      {first && <Note tone="need" title={`${list([...new Set(w!.reports.map((r) => r.by.name))])}: ${WRONG[first.kind][0].toLowerCase()}`} actions={<><Button onClick={() => setOpen(true)}>Find another copy</Button><Button busy={fine.isPending} onClick={() => fine.mutate()}>It's fine</Button></>}>{problem(fine.error) ?? 'movo can look for a copy without this problem.'}</Note>}
      {open && first && <Better id={titleId} kind={first.kind} onClose={() => setOpen(false)} />}
    </>
  );
}
