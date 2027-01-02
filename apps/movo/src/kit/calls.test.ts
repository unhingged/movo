import { expect, test } from 'bun:test';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

/* What movo says in its one small message on a phone and on a tablet, all of it in one list. A message is for what the screen doesn't show, and an error stands where somebody pressed. Whoever adds one adds it here too, and asks the three questions first: is it an error, does the page show the same, is there an Undo? */

const SRC = join(import.meta.dir, '..'), files = ['phone', 'api', 'lost', 'kit', 'player'].flatMap((d) => (readdirSync(join(SRC, d), { recursive: true }) as string[]).map((f) => `${d}/${f}`)).filter((f) => /\.tsx?$/.test(f) && !/\.test\.|\.tv\.|\/kit(-\w+)?\.tsx$|kit\/talk\.tsx$/.test(f));
/** Every call of one of these, with what stands between its brackets, cut at the commas that belong to it */
function calls(name: string): { file: string; args: string[] }[] {
  const all: { file: string; args: string[] }[] = [];
  for (const file of files) {
    const s = readFileSync(join(SRC, file), 'utf8');
    for (const m of s.matchAll(new RegExp(`(?<![\\w.])${name}\\(`, 'g'))) {
      const args: string[] = []; let i = m.index! + m[0].length, from = i, deep = 0, text = '';
      for (const stack: number[] = []; ; i++) {
        const c = s[i]!;
        if (text) { if (c === '\\') i++; else if (c === text) text = ''; else if (text === '`' && c === '$' && s[i + 1] === '{') { stack.push(deep); deep = 0; text = ''; i++; } continue; }
        if (c === "'" || c === '"' || c === '`') text = c;
        else if ('([{'.includes(c)) deep++;
        else if (c === '}' && !deep && stack.length) { deep = stack.pop()!; text = '`'; }
        else if (')]}'.includes(c)) { if (!deep) break; deep--; }
        else if (c === ',' && !deep && !stack.length) { args.push(s.slice(from, i).trim()); from = i + 1; }
      }
      args.push(s.slice(from, i).trim());
      all.push({ file, args });
    }
  }
  return all;
}
const toasts = calls('toast'), undo = (c: { args: string[] }) => !!c.args[1] && c.args[1] !== 'undefined';

test('an error is never said as if something was done', () => {
  for (const { file, args: [text] } of toasts) expect(`${file}: ${text}`).not.toMatch(/\.message|problem\(|failed\(|couldn't|can't|didn't|doesn't|try again/i);
});
test('what goes wrong in a message offers a way out, unless trying again is no use', () => {
  // The first has no room beside its button, and the other came with a link and not with a press
  expect(calls('failed').filter((c) => c.args.length < 2 && /^['"`]/.test(c.args[0]!)).map((c) => c.file).sort()).toEqual(['phone/door/invited.ts', 'phone/find/Send.tsx']);
  for (const c of [...calls('wentWrong'), ...calls('tries')]) expect(c.args.length).toBe(c.args[0]!.startsWith('()') ? 2 : 3);
});
test('these can be taken back', () => {
  expect(toasts.filter(undo).map((c) => `${c.file}: ${c.args[0]}`).sort()).toEqual([
    "api/downloads.ts: s.stayed ?? (s.coming ? coming : done)",
    "api/requests.ts: text",
    "phone/find/below.tsx: 'Marked as fine'",
    "phone/find/cards.tsx: `${brief(x.name)} is off this row`",
    "phone/find/subs/windows.tsx: `${l.name} subtitles are next to the ${film(t.kind)}`",
    "phone/find/subs/windows.tsx: `The ${l.name} subtitles are gone`",
    "phone/find/subs/windows.tsx: text",
    "phone/find/todo.ts: said",
    "phone/pad/PadSearch.tsx: 'Recent searches cleared'",
    "phone/pad/PadSearch.tsx: `\"${short(x)}\" was removed`",
    "phone/parts/Devices.tsx: `${short(d.name)} is signed out`",
    "phone/routes/(tabs)/(home,requests,downloads,library,search)/indexers/[id].tsx: `movo asks ${short(x.name)} last from now on`",
    "phone/routes/(tabs)/(home,requests,downloads,library,search)/people/index.tsx: 'Link turned off'",
    "phone/routes/(tabs)/(search)/search.tsx: 'Recent searches cleared'",
    "phone/routes/(tabs)/(search)/search.tsx: `\"${short(x)}\" was removed`",
    "phone/subtitles/Sheets.tsx: `${SERVICE} is disconnected`",
    "phone/subtitles/reads.ts: 'You get what the home gets'",
  ]);
});
test('these only say something', () => {
  expect(toasts.filter((c) => !undo(c)).map((c) => `${c.file}: ${c.args[0]}`).sort()).toEqual([
    "api/downloads.ts: `${name} answers, and ${many(waited, 'download')} carried on`",
    "api/indexers.ts: `${list(mended)} can be read again`",
    "phone/door/invited.ts: 'You are in this home already'",
    "phone/door/invited.ts: 'You are in this home already'",
    "phone/door/join.ts: `${person.name}, you already had an account here. The invite is still good`",
    "phone/door/tv.ts: `You're at ${theirs.name ?? short(theirs.base)} now`",
    "phone/downloads/Sheets.tsx: said",
    "phone/downloads/room.ts: `${freedLine(d.freed, d.gone.length)}${n ? `, and ${many(n, 'download')} carried on` : ''}`",
    "phone/downloads/room.ts: `${short(d?.title.name ?? 'It')} downloads to ${ends?.path}`",
    "phone/find/actions.tsx: a.outcome === 'asked' || t.needsYes ? `${t.boss} gets a message` : `movo looks for ${episodes.length === 1 ? `episode ${episodes[0]!.number}` : `${episodes.length} episodes`}`",
    "phone/find/remove.ts: `${short(t.name)} was removed`",
    "phone/find/sheets.tsx: 'Sent. You hear when there is another copy'",
    "phone/find/sheets.tsx: `Getting the ${res(o.facts.resolution) || 'other'} one, ${gb(o.size)}`",
    "phone/indexers/useRemove.ts: `${short(x.name)} removed`",
    "phone/player/Screen.tsx: `${short(title)} is closed. Your place is kept`",
    "phone/requests/Sheets.tsx: `${short(name)} gets the question`",
    "phone/routes/(tabs)/(home,requests,downloads,library,search)/account.tsx: `You're at ${there} now`",
    "phone/routes/(tabs)/(home,requests,downloads,library,search)/people/[id].tsx: `${short(p.name)} removed`",
    "phone/routes/door/new.tsx: 'The new password is saved'",
    "phone/routes/sheet/account.tsx: 'The password is changed'",
    "phone/routes/sheet/account.tsx: `You're at ${there} now`",
    "phone/subtitles/Sheets.tsx: 'movo can save here now, and the subtitles are in place'",
  ]);
});
