/* What a device says when a question gets no answer from movo, as one of a few signs. Only what it can really know. Without the device, so that it can be tested. */

/**
 * silence: nobody said anything. refused: a computer is there and nothing listens at this port. name: there is no such name. cert: the certificate isn't right. offline: the device says that it has no way out.
 * other: something answers, and it isn't movo. starting: movo answers, but isn't ready. stuck: movo answers that it can't start, and says why.
 * stranger: something answers there that may well be a movo, but it can't show the key of the one this device knows (who.ts).
 */
export type Sign = 'silence' | 'refused' | 'name' | 'cert' | 'offline' | 'other' | 'starting' | 'stuck' | 'stranger';

/**
 * An iPhone has one sentence for "refused" and for "the computer is off", so that one is `unsure` and gets a second look (look.ts). Its sentences are English, because the app only is.
 * Android says the name of what went wrong. Whatever is new or in another language is silence: nothing is claimed then.
 */
export function signOf(said: string): Sign | 'unsure' {
  // Android
  if (/UnknownHostException/.test(said)) return 'name';
  if (/SSLHandshakeException|SSLPeerUnverifiedException|CertificateException|CertPathValidatorException/.test(said)) return 'cert';
  if (/SSLException/.test(said)) return 'other';
  if (/ConnectException/.test(said)) return /ENETUNREACH|EHOSTUNREACH|ETIMEDOUT|unreachable|timed out/i.test(said) ? 'silence' : 'refused';
  if (/Exception/.test(said)) return 'silence';
  // An iPhone and an Apple TV
  if (/hostname could not be found/i.test(said)) return 'name';
  if (/certificate|SSL error/i.test(said)) return 'cert';
  if (/appears to be offline/i.test(said)) return 'offline';
  if (/could not connect to the server/i.test(said)) return 'unsure';
  return 'silence';
}

/** The same question to a bare connection. An iPhone passes on there what the network itself said: "Connection refused", "Host is down", "No route to host". */
export const refused = (said: string) => /connection refused|ECONNREFUSED/i.test(said);

/** What a proxy says when movo behind it is off or too slow (502, 504, and 520 to 530 at Cloudflare). movo itself never says these, whatever is written in them. */
const passed = (status: number) => status === 502 || status === 504 || (status >= 520 && status <= 530);
/** movo is off, and a proxy that stands before it answers in its place, with a page, with nothing, or with words of its own. A 503 without movo's code is the same. */
export const behind = (status: number, code: unknown) => passed(status) || (status === 503 && typeof code !== 'string');

/** What an answer to "Who am I?" says about whoever gave it. null: it is movo, and it is ready. */
export function answers(status: number, data: unknown): Sign | null {
  const d = (data ?? {}) as { setupDone?: unknown; version?: unknown; code?: unknown };
  if (status >= 200 && status < 300) return typeof d.setupDone === 'boolean' && typeof d.version === 'string' ? null : 'other';
  // movo says everything with a code and a sentence. A page of a proxy, a router or a hotel doesn't
  if (typeof d.code !== 'string' || passed(status)) return 'other';
  // It also says 503 when a disk doesn't answer, and then it is there itself
  return d.code === 'data' ? 'stuck' : status === 503 && (d.code === 'updating' || d.code === 'starting') ? 'starting' : null;
}
