import { useMutation } from '@tanstack/react-query';
import { Button, Group, list, many, Poster, Row, Tag, useToast } from '../../kit';
import type { Need } from '../../slice';
import { answered, files as tell, useAsks, yes } from './api';
import { last, ofDownload, ofFiles, type Ask } from './model';

/** One question can be answered right on the Overview. Several lead to the page. */
export function useAskNeeds(): Need[] {
  const { files: f, loads: l = [] } = useAsks(), questions = (f?.questions ?? 0) + l.length, n = f?.files ?? 0, d = l.length;
  if (!questions) return [];
  // A file nobody asked for can wait. It doesn't count in the number next to Overview
  const quiet = !d, base = { order: d ? 80 : 130, quiet, requestIds: l.flatMap((c) => c.requestId ?? []) }, q = d ? ofDownload(l[0]!) : f?.items[0] && ofFiles(f.items[0]);
  if (questions === 1 && q) {
    const fast = q.mode === 'is' || q.mode === 'add', to = `/checks?id=${q.id}`, t = q.title;
    return [{ ...base, id: `check-${q.id}`, tone: quiet ? undefined : 'need', icon: 'film', poster: t && !t.none ? { id: t.id, name: t.name } : undefined, title: q.h, text: q.why, to, acts: <><Button to={to} label={`${fast ? 'Look at' : 'Answer about'} ${t?.name ?? last(q.file)}`}>{fast ? 'Look' : 'Answer'}</Button>{fast && <Yes of={q} />}</> }];
  }
  const each = 'One press answers each';
  return [{
    ...base, id: d ? 'check' : 'files', tone: quiet ? undefined : 'need', icon: 'eye', title: `${d && n ? `${questions.toLocaleString('en-US')} things` : d ? many(d, 'download') : many(n, 'file')} movo isn't sure about`,
    text: d && !n ? `${list(l.map((c) => c.title.name || last(c.release)))}. ${each}.` : `${questions === n + d ? each : `${many(questions, 'question')}, and one press answers each`}. No file is changed.`, to: '/checks', acts: <Button to="/checks">Answer</Button>,
  }];
}

function Yes({ of: q }: { of: Ask }) {
  const toast = useToast(), t = q.title!;
  const go = useMutation({
    mutationFn: () => (q.f ? tell([{ sets: q.f.sets, titleId: t.id, was: null }]) : yes(q.id, `${t.name} is in the library`)),
    onSuccess: (d) => toast(d.say ?? (q.f ? `It's ${t.name}` : `${t.name} goes into the library`), d.undo && (() => void d.undo!().catch((e: Error) => toast(e.message)).then(answered))), onError: (e) => toast(e.message), onSettled: answered,
  });
  return <Button icon="check" busy={go.isPending} label={`${q.h} Yes`} onClick={() => go.mutate()}>Yes</Button>;
}

/** The line on the library page. */
export default function LibraryAsks() {
  const f = useAsks().files, first = f?.items[0];
  if (!f || !first) return null;
  const q = ofFiles(first), t = q.title;
  return <Group><Row k="asks" {...(t ? { img: <Poster id={t.id} title={t.name} size="s" quiet none={t.none} /> } : { icon: 'film' })} title={f.files > 1 ? `${many(f.files, 'file')} movo isn't sure about` : "A file movo isn't sure about"} sub={`${q.h}${f.questions > 1 ? ` And ${(f.questions - 1).toLocaleString('en-US')} more` : ''}`} trail={<Tag tone="need" icon="eye">Answer</Tag>} to="/checks?from=library" /></Group>;
}
