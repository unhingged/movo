import { lazy, Suspense, useState, type ReactNode } from 'react';
import { Button } from '../../kit';
import { isFull, useDownloads, useRuns } from './api';

const SpaceSheet = lazy(() => import('./SpaceSheet').then((m) => ({ default: m.SpaceSheet })));

/** On the page of a request that waits for room. When it is the folder it downloads to that is full, there are other ways out than making room in the library. children: those of the library. */
export default function RequestSpace({ requestId, main, children }: { requestId: string; main?: boolean; children?: ReactNode }) {
  const d = useDownloads(useRuns()).data?.now.find((x) => x.requestId === requestId && isFull(x)), [open, setOpen] = useState<typeof d>();
  return <>{d ? <Button main={main} onClick={() => setOpen(d)}>See options</Button> : children}{open && <Suspense><SpaceSheet of={open} onClose={() => setOpen(undefined)} /></Suspense>}</>;
}
