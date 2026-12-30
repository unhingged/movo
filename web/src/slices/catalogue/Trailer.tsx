import { useEffect, useRef, useState } from 'react';
import type { TrailerView } from '../../api/types';
import { Button, Icon } from '../../kit';

/* The trailer takes the place of the wide picture, and nothing of movo's lies over YouTube's player. Before somebody presses there is no request to YouTube,
   not even for a picture. The player says by message whether it plays: these are the messages of YouTube's own script for pages, without that script, because
   movo runs no code of others. When one trailer isn't allowed here, the next one gets its turn. */
const HOST = 'https://www.youtube-nocookie.com', WAIT = 12_000;

export type Playing = 'load' | 'play' | 'gone' | 'off';

function Player({ of: t, name, onSay }: { of: TrailerView; name: string; onSay: (what: 'plays' | 'refused' | 'silent' | 'over') => void }) {
  const frame = useRef<HTMLIFrameElement>(null), tell = useRef(onSay);
  tell.current = onSay;
  useEffect(() => {
    const ask = (what: object) => frame.current?.contentWindow?.postMessage(JSON.stringify({ ...what, id: 1, channel: 'widget' }), '*');
    let heard = false, knock = 0;
    const late = window.setTimeout(() => tell.current('silent'), WAIT), quiet = () => { clearTimeout(late); clearInterval(knock); };
    const hear = (e: MessageEvent) => {
      if (e.origin !== HOST || e.source !== frame.current?.contentWindow || typeof e.data !== 'string') return;
      let said: { event?: string; info?: unknown };
      try { said = JSON.parse(e.data) as typeof said; } catch { return; }
      if (!heard) { heard = true; quiet(); for (const event of ['onError', 'onStateChange']) ask({ event: 'command', func: 'addEventListener', args: [event] }); tell.current('plays'); }
      if (said.event === 'onError') tell.current('refused');
      if (said.event === 'onStateChange' && said.info === 0) tell.current('over');
    };
    const loaded = () => { clearInterval(knock); if (!heard) { ask({ event: 'listening' }); knock = window.setInterval(() => ask({ event: 'listening' }), 250); } };
    addEventListener('message', hear);
    frame.current?.addEventListener('load', loaded);
    return () => { quiet(); removeEventListener('message', hear); };
  }, []);
  return <iframe ref={frame} title={`Trailer of ${name}`} src={`${HOST}/embed/${encodeURIComponent(t.key)}?autoplay=1&playsinline=1&enablejsapi=1&origin=${encodeURIComponent(location.origin)}`} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen" allowFullScreen />;
}

const No = ({ icon, head, text, children }: { icon: 'film' | 'wifioff'; head: string; text: string; children: React.ReactNode }) => <div className="ti-no" role="alert"><Icon name={icon} /><h2>{head}</h2><p>{text}</p><div className="acts">{children}</div></div>;

/** Draw it with a new key to begin again. */
export function Trailer({ of: all, name, onAgain, onClose }: { of: TrailerView[]; name: string; onAgain: () => void; onClose: () => void }) {
  const [at, setAt] = useState(0), [is, setIs] = useState<Playing>(() => (navigator.onLine ? 'load' : 'off')), on = is === 'play', next = all[at + 1];
  return (
    <div className="ti-tube" data-k="tube" role="group" aria-label={`Trailer of ${name}`}>
      <div className="ti-turn">
        <div className={`ti-film ${on ? 'on' : ''}`}>
          {(is === 'load' || on) && <Player key={at} of={all[at]!} name={name} onSay={(what) => (what === 'over' ? onClose() : what === 'refused' && next ? (setAt(at + 1), setIs('load')) : setIs(what === 'plays' ? 'play' : what === 'refused' ? 'gone' : 'off'))} />}
          {is === 'load' && <div className="ti-no" role="status"><i className="spin" /><p>Asking YouTube</p></div>}
          {is === 'gone' && <No icon="film" head="YouTube doesn't play this one here" text="It may have been taken down, or not be allowed in this country."><Button icon="open" href={`https://www.youtube.com/results?search_query=${encodeURIComponent(name)}%20trailer`}>Open YouTube</Button></No>}
          {is === 'off' && <No icon="wifioff" head="No way to YouTube right now" text="The trailer is on the internet. What is in your library still plays."><Button icon="refresh" onClick={onAgain}>Try again</Button></No>}
        </div>
        <div className="ti-under">
          <p>{on && <><b>Trailer, from YouTube</b><small><a href="https://www.youtube.com/t/terms" target="_blank" rel="noopener noreferrer">YouTube's terms</a><a href="https://policies.google.com/privacy" target="_blank" rel="noopener noreferrer">Google's privacy policy</a></small></>}</p>
          <Button className="ti-shut" icon="close" label="Close the trailer" onClick={onClose}>Close</Button>
        </div>
      </div>
    </div>
  );
}
