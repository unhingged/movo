import { problem } from '../../api/client';
import { Button, Group, Load, Note, Page, Row } from '../../kit';
import { useAtOnce, useBusy, usePlaySettings, watching } from './api';
import type { PlayBusy } from '../../api/types';
import './play.css';

const MOST = 8;
function work({ watching: n, converting: c }: PlayBusy) {
  if (!n && !c) return 'The server has nothing to do.';
  if (!c) return 'The server only sends the files. That is hardly any work.';
  return `The server converts ${c >= n ? (n === 1 ? 'their film' : 'all their films') : c === 1 ? 'one of the films' : `${c} of the films`} while they watch. That is hard work.`;
}

/** Settings, Playing. How much is going on, and never who or what. */
export default function Playing() {
  const busy = useBusy(), settings = usePlaySettings(), set = useAtOnce(), wrong = problem(set.error);
  return (
    <Page title="Playing">
      <Load of={busy}>{(b) => <Load of={settings}>{({ atOnce: n }) => (
        <>
          {wrong && <Note tone="fail" title={wrong} />}
          <Group head="Right now" foot="movo never shows who watches, or what. Not to you either.">
            <div className="wa-now" role="status">
              <div><b>{watching(b)}</b><p>{work(b)}</p></div>
              {n > 0 && <span className="wa-slots" role="img" aria-label={`${b.converting} of ${n} conversions in use`}>{Array.from({ length: n }, (_, i) => <i key={i} className={i < b.converting ? 'on' : ''} />)}</span>}
            </div>
          </Group>
          <Group head="How much the server may do" foot="Start with 2. If films stop and wait while two people watch, take 1.">
            <div className="row">
              <span className="body"><b>Films it converts at once</b><small>{n ? 'Whoever comes after that hears it at once, and can try again later.' : "A film that a screen can't play as it is doesn't start there."}</small></span>
              <span className="trail wa-count"><Button icon="minus" label="One less" disabled={n <= 0} onClick={() => set.mutate({ atOnce: n - 1 })} /><output aria-live="polite">{n || 'None'}</output><Button icon="plus" label="One more" disabled={n >= MOST} onClick={() => set.mutate({ atOnce: n + 1 })} /></span>
            </div>
          </Group>
          <Group head="How a film gets to a screen" foot="movo takes the way with the least work by itself.">
            <Row icon="checkcircle" tone="ready" title="The file as it is" sub="The screen can play it. No work for the server." />
            <Row icon="checkcircle" tone="ready" title="In a new wrapper" sub="The picture stays the same, sometimes the sound is changed. Hardly any work." />
            <Row icon="gauge" tone="run" title="Converted" sub="The screen can't play the file, or somebody chose a smaller picture. Hard work." />
          </Group>
        </>
      )}</Load>}</Load>
    </Page>
  );
}
