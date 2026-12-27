import { useMutation } from '@tanstack/react-query';
import { useState } from 'react';
import { api, problem } from '../../api/client';
import type { TitleCard, UnsureView } from '../../api/types';
import { Button, Code, many, Note, Sheet, useToast } from '../../kit';
import { useFolders } from './api';
import { TitlePicker } from './TitlePicker';

/** Which title is this file? Nothing happens to the file. was: the title movo took it for. */
export function MatchSheet({ of: u, was, onClose }: { of: UnsureView; was?: string; onClose: () => void }) {
  // "Movies/arrival.2016.mkv": from the library's folder on
  const top = useFolders().data?.find((f) => u.file.startsWith(f.path))?.path.replace(/[^\\/]*$/, '') ?? '';
  const [title, setTitle] = useState<TitleCard | null>(null), toast = useToast(), path = `/library/unsure/${u.id}` as const;
  const back = () => void api('DELETE', path);
  const say = useMutation({
    mutationFn: (titleId: string | null) => api('PUT', path, { titleId }),
    onSuccess: (_, titleId) => { onClose(); toast(titleId ? `It's ${title!.name}` : `movo leaves ${u.files === 1 ? 'this file' : 'these files'} alone`, was ? undefined : back); },
  });
  return (
    <Sheet title="Which title is this?" onClose={onClose} main={{ label: 'Use this title', disabled: !title, busy: say.isPending, onClick: () => say.mutate(title!.id) }}>
      <p className="me-text"><Code>{u.file.slice(top.length)}</Code>{u.files > 1 && <><br />and {many(u.files - 1, 'more file')} in the same place</>}</p>
      {problem(say.error) && <Note tone="fail" title="That didn't work">{problem(say.error)}</Note>}
      <TitlePicker short kind={u.kind} value={title} onChange={setTitle} guesses={u.guesses} foot={`The ${u.files === 1 ? 'file stays where it is and keeps its' : 'files stay where they are and keep their'} name.`} />
      <Button onClick={() => say.mutate(null)}>{u.files === 1 ? 'Leave this file out' : 'Leave these files out'}</Button>
    </Sheet>
  );
}
