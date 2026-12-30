import type Hls from 'hls.js';

/* The one video on this page. It is made in the press on "Watch": Safari only lets a film with sound begin in a press, and the answer of the server comes too late for that. */
let one: HTMLVideoElement | undefined;
export function film(): HTMLVideoElement {
  if (one) return one;
  one = document.createElement('video');
  one.playsInline = true;
  one.preload = 'auto';
  return one;
}
export function prime() {
  const v = film();
  if (!v.currentSrc) void v.play().catch(() => {});
}

/** line: movo doesn't answer. late: this address is over. broken: the browser can't play what came. */
export type Trouble = 'line' | 'late' | 'broken';
export interface Reel { leave(): void; again(): void; sound(index: number): void }

/** Safari plays parts by itself, and keeps AirPlay and HDR that way. */
const native = () => 'WebKitPlaybackTargetAvailabilityEvent' in window && !!film().canPlayType('application/vnd.apple.mpegurl');

/** Puts a film into the video, so that it begins at this second. */
export function thread(v: HTMLVideoElement, url: string, parts: boolean, at: number, trouble: (t: Trouble) => void): Reel {
  let gone = false, hls: Hls | undefined, mended = false;
  const start = () => { if (Math.abs(v.currentTime - at) > 0.5) v.currentTime = at; };
  const failed = () => {
    if (gone || !v.error || hls) return;
    if (v.error.code === MediaError.MEDIA_ERR_NETWORK) { trouble('line'); return; }
    // The video only says that it couldn't. Whether it is the line, the address or the film, the server knows
    fetch(url, { headers: { Range: 'bytes=0-0' } }).then((a) => { if (!gone) trouble(a.status === 404 || a.status === 410 ? 'late' : a.ok ? 'broken' : 'line'); void a.body?.cancel(); }, () => { if (!gone) trouble('line'); });
  };
  const plain = () => { v.addEventListener('loadedmetadata', start, { once: true }); v.src = url; v.load(); };
  v.addEventListener('error', failed);

  if (!parts || native()) plain();
  else void import('hls.js').then(({ default: Player, Events, ErrorTypes }) => {
    if (gone) return;
    if (!Player.isSupported()) { if (v.canPlayType('application/vnd.apple.mpegurl')) plain(); else trouble('broken'); return; }
    // The first part of a film that is being converted takes a while. No worker: these parts need no unpacking, and the page's rules stay strict
    const slow = { maxTimeToFirstByteMs: 40_000, maxLoadTimeMs: 120_000, timeoutRetry: { maxNumRetry: 2, retryDelayMs: 0, maxRetryDelayMs: 0 }, errorRetry: { maxNumRetry: 4, retryDelayMs: 500, maxRetryDelayMs: 4000 } };
    hls = new Player({ startPosition: at, enableWorker: false, maxBufferLength: 60, maxMaxBufferLength: 180, backBufferLength: 60, enableWebVTT: false, enableIMSC1: false, enableCEA708Captions: false, renderTextTracksNatively: false, fragLoadPolicy: { default: slow } });
    hls.on(Events.ERROR, (_, e) => {
      if (gone || !e.fatal) return;
      if (e.type === ErrorTypes.NETWORK_ERROR) { const code = e.response?.code ?? 0; trouble(code === 404 || code === 410 ? 'late' : 'line'); return; }
      if (e.type === ErrorTypes.MEDIA_ERROR && !mended) { mended = true; hls!.recoverMediaError(); return; }
      trouble('broken');
    });
    hls.loadSource(url);
    hls.attachMedia(v);
  }, () => { if (!gone) trouble('line'); });

  return {
    /** The line is back. */
    again: () => { if (hls) hls.startLoad(); },
    /** Another sound of the same film: the picture goes on. */
    sound: (i) => {
      if (hls) { hls.audioTrack = i; return; }
      const all = (v as unknown as { audioTracks?: ArrayLike<{ enabled: boolean }> }).audioTracks;
      if (all) for (let n = 0; n < all.length; n++) all[n].enabled = n === i;
    },
    leave: () => {
      gone = true;
      v.removeEventListener('error', failed);
      v.removeEventListener('loadedmetadata', start);
      hls?.destroy();
      v.pause();
      v.removeAttribute('src');
      v.load();
    },
  };
}
