// A download stands still: look at it, and take the next best release
export default async (t) => {
  await t.see('Blade Runner 2049');
  await t.see('No progress for 40 minutes');
  await t.look('activity');
  await t.press('Blade Runner 2049');
  await t.see('At 6 hours movo takes the next best release by itself.');
  await t.look('stalled');
  const old = t.real && (await t.api('GET', '/requests/r3')).request.release?.name;
  await t.press('Take the next best now');
  await t.gone('Take the next best now');
  await t.look('next');
  if (t.real) {
    const r = (await t.api('GET', '/requests/r3')).request;
    t.is([r.stuck, r.release?.name === old], [null, false], 'another release is on its way');
  }
  await t.until('Ready to watch');
  await t.look('ready');
};
