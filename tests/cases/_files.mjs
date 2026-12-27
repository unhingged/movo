/** What really lies in a folder of the server: { path, size, id, names } for each file, id is its number on the disk. */
export const files = async (t, path) => (await (await t.page.request.get(`${t.at}/stage/files`, { params: { path } })).json()).filter((f) => f.size != null);
export const paths = async (t, path) => (await files(t, path)).map((f) => f.path);
/** The films of this name that weren't there before. Other people's files may lie in the same folder. */
export const fresh = (now, before, name) => now.filter((f) => name.test(f.path) && /\.mkv$/.test(f.path) && !before.some((b) => b.path === f.path && b.id === f.id));
/** movo tests a folder with a small file of its own. None of them may stay. */
export const clean = async (t, ...folders) => { for (const f of folders) t.is((await paths(t, f)).filter((p) => /movo-test/.test(p)), [], `test files left in ${f}`); };

/** The download app runs again in the moment somebody presses Test again. Any sooner, and movo can notice by itself, so the button is gone before the press. */
export const runsAgain = async (t, kind = 'qbittorrent') => {
  if (t.real) await t.page.route(new RegExp(`/api/clients/${kind}/test$`, 'i'), async (route) => { await t.page.request.post(`${t.at}/stage/mend/${kind}?settle=false`); await route.continue(); }, { times: 1 });
};
