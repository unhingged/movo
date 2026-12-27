// Two holes in season 3: movo looks for both, and nothing that is here is touched
export default async (t) => {
  await t.see('2 episodes are missing');
  await t.see('Episodes 4 and 7 of season 3. The rest is here.');
  await t.look('title');
  const before = t.real ? await episodes(t) : [];
  await t.press('Look for both');
  await t.see('movo looks for 2 episodes');
  await t.see('2 missing episodes on the way');
  await t.look('both');
  await t.until('episodes are here', 90);
  await t.look('complete');
  if (t.real) {
    const now = await episodes(t);
    t.is(before.filter((f) => !now.includes(f)), [], 'files that were here before and are gone');
    t.is(['S03E04', 'S03E07'].filter((e) => now.some((f) => f.includes(e))), ['S03E04', 'S03E07'], 'the two that were missing');
  }
};
const episodes = async (t) => (await (await t.page.request.get(`${t.at}/stage/files?path=/media/Series`)).json()).map((f) => f.path).filter((p) => /The Bear.*\.mkv$/.test(p));
