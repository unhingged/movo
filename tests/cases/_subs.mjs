/* What several tests about subtitles need */
/** The three made-up files of the prototype. In the app the same three are really chosen, one after the other. */
export async function file(t, name, { minutes = 0, button = 'Choose a file' } = {}) {
  if (!t.real) { if (!(await t.words()).includes('On this computer')) await t.press(button); await t.press(name); return; }
  const stamp = (s) => `${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')},000`, SAY = ['Azt hittem, már nem jössz el.', 'Megígértem, hogy itt leszek.', 'Akkor most mit csinálunk?', 'Várunk. Hosszú még az éjszaka, és nincs hová menni.', 'Őszintén szólva, ez így nagyon jó.'];
  const text = name.endsWith('.pdf') ? '%PDF-1.4 a made-up document' : Array.from({ length: Math.max(3, minutes * 12) }, (_, i) => `${i + 1}\n${stamp(i * 5 + 1)} --> ${stamp(i * 5 + 3)}\n${SAY[i % SAY.length]}\n`).join('\n');
  await t.page.locator('input[type=file]').setInputFiles({ name, mimeType: 'application/octet-stream', buffer: Buffer.from(text) });
}
/** How far the lower bars stand from the upper ones, in points. The prototype has a phone beside it. */
export const apart = (t) => t.page.evaluate((s) => { const [a, b] = [...document.querySelector(s).querySelectorAll('.sb-lanes p')].map((p) => p.firstElementChild.getBoundingClientRect().left); return Math.round(b - a); }, t.scope);
export const pressed = (t, name) => t.page.evaluate(([s, n]) => [...document.querySelector(s).querySelectorAll('button')].filter((b) => (b.getAttribute('aria-label') || b.innerText).trim() === n).map((b) => b.disabled), [t.scope, name]);
/** The line on the page of a film, the page with every language, and one of them. */
export async function open(t, line, language) { await t.press(line); await t.see('You switch them on and off while you watch'); if (language) { await t.press(language); await t.see('Do they fit?'); } }

/** The made-up OpenSubtitles answers at once, and then nobody can read what movo says while it looks. This keeps "here" back until that was read: const go = await slowly(t); … go(); Once for every time it looks. */
export const slowly = async (t) => {
  let go; const read = new Promise((ok) => { go = ok; });
  if (t.real) await t.page.route(/\/subtitles\/titles\/[^/?]+$/, async (r) => { try { const a = await r.fetch(), looks = (await a.text()).includes('"looking"'); if (!looks) await read; await r.fulfill({ response: a }); } catch { /* the page asked again */ } });
  return go;
};
