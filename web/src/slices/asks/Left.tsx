import { useMutation } from '@tanstack/react-query';
import { Button, Code, Group, many, Row, useToast } from '../../kit';
import type { LeftOutView } from '../../api/types';
import { answered, askAgain, useLeft } from './api';
import { last } from './model';

/** What movo was told to leave out, in Settings, Folders. */
export default function Left() {
  const left = useLeft().data, toast = useToast();
  const ask = useMutation({ mutationFn: (x: LeftOutView) => askAgain(x.id), onSuccess: (d, x) => toast(`movo asks about ${last(x.path)} again`, d.undo && (() => void d.undo!().catch((e: Error) => toast(e.message)).then(answered))), onError: (e) => toast(e.message), onSettled: answered });
  if (!left || !left.folders.length && !left.files.length) return null;
  const again = (x: LeftOutView, name: string) => <Button busy={ask.isPending && ask.variables.id === x.id} label={`Ask about ${name} again`} onClick={() => ask.mutate(x)}>Ask again</Button>;
  return (
    <Group head="Left out" foot={`${left.moreFiles ? `And ${many(left.moreFiles, 'more file')}. ` : ''}movo doesn't show what is in here, and doesn't ask about it. The files stay where they are.`}>
      {left.folders.map((x) => <Row key={x.id} k={`left-${x.id}`} icon="folder" title={<Code>{x.path}</Code>} sub={`${many(x.files, 'file')}, and new ones too`} trail={again(x, x.path)} />)}
      {left.files.map((x) => <Row key={x.id} k={`out-${x.id}`} icon="film" title={<Code>{last(x.path)}</Code>} sub={x.path.slice(0, -last(x.path).length - 1)} trail={again(x, last(x.path))} />)}
    </Group>
  );
}
