// Change a request before you approve it: every choice says what it gets
export default async (t) => {
  await t.see('Slow Horses');
  await t.see('Lili and Áron asked for it');
  await t.see('Everyone at work talks about it.');
  await t.see('Waiting for approval');
  await t.see('12 episodes');
  await t.look('asked');
  await t.press('Pick episodes');
  await t.look('episodes');
  await t.press('Close episodes');
  await t.press('All seasons');
  await t.see('36 episodes');
  await t.see('152 GB', 20000);
  await t.look('all');
  await t.press('Back to what was asked');
  await t.see('12 episodes');
  await t.press('2', { inside: 'Seasons' });
  await t.gone('12 episodes');
  await t.press('Best there is');
  await t.look('changed');
  await t.press('Paste a link');
  await t.see('For a release you found yourself.');
  await t.look('link');
  await t.press('Cancel');
  await t.press('Use a file you have');
  await t.see('Nothing is downloaded. movo names the file, puts it in the library and tells Lili and Áron.');
  await t.look('file');
  await t.press('Cancel');
  await t.press('Approve and start now');
  await t.gone('Waiting for approval');
  await t.look('approved');
  if (t.real) {
    const r = (await t.api('GET', '/requests/r2')).request;
    t.is([r.seasons, r.qualityId, r.state === 'asked'], [[1], 'best', false], 'the request');
  }
};
