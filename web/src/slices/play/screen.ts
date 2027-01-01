import type { PlayScreen, ScreenSound, ScreenVideo } from '../../api/types';

/* What this browser can really play. It is asked for each kind of picture and sound, at the size it would come in, because "maybe" helps nobody. */
const PICTURES: [codec: string, bits: number, name: string][] = [
  ['h264', 8, 'video/mp4; codecs="avc1.640033"'], ['hevc', 8, 'video/mp4; codecs="hvc1.1.6.L150.B0"'], ['hevc', 10, 'video/mp4; codecs="hvc1.2.4.L150.B0"'],
  ['av1', 8, 'video/mp4; codecs="av01.0.12M.08"'], ['av1', 10, 'video/mp4; codecs="av01.0.12M.10"'], ['vp9', 8, 'video/mp4; codecs="vp09.00.51.08"'], ['vp9', 10, 'video/mp4; codecs="vp09.02.51.10"'],
];
const SOUNDS: [codec: string, name: string, channels: number][] = [
  ['aac', 'audio/mp4; codecs="mp4a.40.2"', 6], ['mp3', 'audio/mpeg', 2], ['ac3', 'audio/mp4; codecs="ac-3"', 6], ['eac3', 'audio/mp4; codecs="ec-3"', 8], ['flac', 'audio/mp4; codecs="flac"', 8], ['opus', 'audio/mp4; codecs="opus"', 8],
];
const SIZES: [width: number, height: number, bitrate: number][] = [[3840, 2160, 30_000_000], [1920, 1080, 12_000_000], [1280, 720, 5_000_000]];

const probe = () => document.createElement('video');

/** The largest it plays without stuttering. Parts go through the same decoder, so the way of a file answers for both. */
async function largest(name: string, more: Partial<VideoConfiguration> = {}): Promise<number> {
  if (!probe().canPlayType(name)) return 0;
  if (!navigator.mediaCapabilities) return 1080;
  const all = await Promise.all(SIZES.map(([width, height, bitrate]) => navigator.mediaCapabilities.decodingInfo({ type: 'file', video: { contentType: name, width, height, bitrate, framerate: 24, ...more } }).then((a) => a.supported && a.smooth, () => false)));
  return SIZES[all.indexOf(true)]?.[1] ?? 0;
}

/** HDR only where the display can show it. On any other one movo's own way to a normal picture looks the same in every browser. */
async function light(video: ScreenVideo[]): Promise<string[]> {
  if (!matchMedia('(dynamic-range: high)').matches || !video.some((v) => v.bits >= 10)) return [];
  const can = (codecs: string) => !!probe().canPlayType(`video/mp4; codecs="${codecs}"`);
  return ['hdr10', 'hdr10Plus', 'hlg', ...(can('dvh1.05.06') || can('dvh1.08.07') ? ['dolbyVision'] : [])];
}

async function look(): Promise<PlayScreen> {
  const v = probe(), sizes = await Promise.all(PICTURES.map(([, , name]) => largest(name)));
  const video = PICTURES.flatMap(([codec, bits], i): ScreenVideo[] => (sizes[i] ? [{ codec, bits, height: sizes[i] }] : []));
  const sound = SOUNDS.flatMap(([codec, name, channels]): ScreenSound[] => (v.canPlayType(name) ? [{ codec, channels }] : []));
  const containers = ['mp4', 'hls', ...(v.canPlayType('video/quicktime') ? ['mov'] : []), ...(v.canPlayType('video/webm; codecs="vp9, opus"') ? ['webm'] : [])];
  return { kind: 'browser', containers, video, hdr: await light(video), sound, most: null, evens: true };
}

/** What every browser plays. For the moment after one said it can play a film and then couldn't. */
const PLAIN: PlayScreen = { kind: 'browser', containers: ['hls'], video: [{ codec: 'h264', bits: 8, height: 1080 }], hdr: [], sound: [{ codec: 'aac', channels: 2 }], most: null, evens: true };

let known: Promise<PlayScreen> | undefined;
export const screen = (plain = false) => (plain ? Promise.resolve(PLAIN) : (known ??= look()));
// A window that moved to another display may show HDR now, or no longer
matchMedia('(dynamic-range: high)').addEventListener('change', () => { known = undefined; });
