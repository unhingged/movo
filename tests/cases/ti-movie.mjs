// What you'd get before you ask, then ask, approve and watch it come
export default async (t) => {
  await t.see('Not in the library yet');
  await t.see('What you\'d get');
  await t.look('title');
  await t.as('aron', 'title', { id: 'dune' });
  await t.see('once Nóra says yes');
  await t.look('aron');
  await t.press('Ask for it');
  await t.look('sheet');
  await t.press('Ask');
  await t.see('Waiting for approval');
  await t.look('asked');
  await t.as('nora', 'title', { id: 'dune' });
  await t.see('Áron asked for it. You decide.');
  // The message under Áron's request goes by itself
  await t.gone('Undo', 12000);
  await t.look('decide');
  await t.press('Approve');
  await t.see('Approved. Áron will hear about it.');
  await t.until('Downloading,');
  await t.look('downloading');
  // The file calls itself "Dune Part One", so somebody has to say that it is the right film
  await t.until('Waiting for a check', 90);
  await t.gone('Undo', 12000);
  await t.look('check');
  await t.press('Open the request');
  await t.look('request');
  await t.press('Check it');
  await t.see('The file is called "Dune Part One"');
  await t.press('Looks right');
  await t.go('title', { id: 'dune' });
  await t.until('Ready to watch', 90);
  await t.see('Your copy');
  // The request is over a moment after the film is here
  await t.until('Find another copy', 30);
  await t.gone('Undo', 12000);
  await t.look('ready');
  if (t.real) {
    const files = await (await t.page.request.get(`${t.at}/stage/files?path=/media/Movies`)).json();
    t.is(files.some((f) => /Dune \(2021\)\/.*\.mkv$/.test(f.path) && f.size > 1e9), true, 'the film is in the folder');
    t.is((await t.api('GET', '/titles/m-438631')).standing.kind, 'here', 'where Dune stands');
  }
};
