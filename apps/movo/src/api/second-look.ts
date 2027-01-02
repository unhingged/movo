import { refused, type Sign } from './signs';

/** An iPhone says "Could not connect" for a computer that is off and for one where nothing listens. A bare connection to the same place is told the difference. It carries no sign-in, and movo closes it. */
export const secondLook = (base: string, most = 1500, /** What it said, word for word. Only the page for building wants it (phone/routes/kit-net.tsx) */ hear?: (said: string) => void) => new Promise<Sign>((done) => {
  let socket: WebSocket | undefined;
  const end = (s: Sign) => { clearTimeout(late); if (socket) { socket.onerror = socket.onopen = socket.onclose = null; try { socket.close(); } catch { /* it never opened */ } } done(s); }, late = setTimeout(() => end('silence'), most);
  try {
    socket = new WebSocket(`${base.replace(/^http/, 'ws')}/live`);
    const said = (e: unknown) => { const { message = '', reason = '' } = (e ?? {}) as { message?: string; reason?: string }; hear?.(message || reason || 'nothing'); return message; };
    socket.onerror = (e) => end(refused(said(e)) ? 'refused' : 'silence');
    socket.onclose = (e) => { said(e); end('silence'); };
    socket.onopen = () => { hear?.('it opened'); end('silence'); };
  } catch { end('silence'); }
});
