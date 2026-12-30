import { useMutation } from '@tanstack/react-query';
import { useRef, useState, type DragEvent } from 'react';
import { api, problem } from '../../api/client';
import type { PutSubtitleFile, SubtitleDone, SubtitleFile } from '../../api/types';
import { Button, Code, Field, Icon, Note, Sheet, useToast } from '../../kit';
import { parts } from '../downloads/api';
import { again, path, spot as fields, useMine, useUndo, works } from './api';
import type { OneProps } from './One';
import { End, Still, Ticked, ticks } from './pieces';
import { film, inOrder } from './words';

const MOST = 5e6;

/** A file of somebody's own. movo reads it first and says what it found, and only then puts it next to the film. */
export function File({ of: t, lang: { language: l }, spot, onClose }: OneProps & { onClose: () => void }) {
  const pick = useRef<HTMLInputElement>(null), [chosen, setChosen] = useState<string>(), [over, setOver] = useState(false), [big, setBig] = useState<string>(), all = useMine().data?.all ?? [l], toast = useToast(), { undo } = useUndo(), of = film(t.kind);
  const read = useMutation({ mutationFn: (f: globalThis.File) => api<SubtitleFile>('POST', `${path(t.titleId, l.code, '/file')}?${new URLSearchParams({ name: f.name, ...(spot ? { season: String(spot.season), episode: String(spot.episode) } : {}) })}`, f), onSuccess: (f) => setChosen(f.looks?.code ?? l.code) }), f = read.data;
  const put = useMutation({ mutationFn: () => api<SubtitleDone>('PUT', path(t.titleId, chosen!, `/file/${encodeURIComponent(f!.ticket!)}`), fields(spot) satisfies PutSubtitleFile), onSuccess: async (d) => { await again(); onClose(); toast(`${all.find((x) => x.code === chosen)?.name ?? l.name} subtitles are next to the ${of}`, undo(d.undo)); } });
  const take = (file?: globalThis.File) => { if (!file) return; put.reset(); setBig(file.size > MOST ? `${(file.size / 1e6).toFixed(0)} MB` : undefined); if (file.size <= MOST) read.mutate(file); }, choose = () => pick.current?.click();
  const drop = (e: DragEvent) => { e.preventDefault(); setOver(false); take(e.dataTransfer.files[0]); }, other = <Button icon="folder" busy={read.isPending} onClick={choose}>Choose another file</Button>;
  const bad = big ? ['This file is too large', `Subtitles need less than 5 MB, and this one has ${big}. Is it something else?`] : f?.problem ? parts(f.problem.message) : null, good = !bad && f?.ticket ? f : null;
  return (
    <Sheet title="Put in a file" cancel="Cancel" onClose={onClose} main={good ? { label: 'Put it in', busy: works(put), onClick: () => put.mutate() } : undefined}>
      <input ref={pick} type="file" hidden accept=".srt,.ass,.ssa,.vtt,.sub,.zip" aria-label="Subtitle file" onChange={(e) => { take(e.target.files?.[0]); e.target.value = ''; }} />
      {problem(put.error) && <Note tone="fail" title={problem(put.error)} />}
      {problem(read.error) && <Note tone="fail" title={problem(read.error)} />}
      {bad ? <Note tone="fail" title={bad[0]} actions={other}>{bad[1]}</Note> : good ? (
        <>
          <Still id={t.titleId} at={spot} kind={t.kind} lang={chosen!} line={good.lines[0] ?? { at: 0, text: '' }} />
          <div className="sb-under"><Code>{good.name}</Code><Button busy={read.isPending} onClick={choose}>Another file</Button></div>
          <Field label="Language" value={chosen!} onChange={setChosen} options={inOrder(all).map((x) => [x.code, x.name])} help={good.looks ? `movo read a few lines, and they look ${good.looks.name}.` : "movo can't tell the language. Is this the right one?"} />
          <Ticked of={ticks(good.steps)} />
          <End>movo saves it next to the {of} as <Code>{`${good.stem}.${chosen}.srt`}</Code></End>
        </>
      ) : (
        <div className={`sb-drop ${over ? 'over' : ''}`} onDragOver={(e) => { e.preventDefault(); setOver(true); }} onDragLeave={() => setOver(false)} onDrop={drop}>
          <Icon name="upload" /><b>Drop a subtitle file here</b><p>Its name usually ends in .srt, .ass or .vtt. A .zip works too.</p>
          <Button icon="folder" busy={read.isPending} onClick={choose}>{read.isPending ? 'Reading it' : 'Choose a file'}</Button>
        </div>
      )}
    </Sheet>
  );
}
