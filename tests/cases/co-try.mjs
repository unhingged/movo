// See what they find, and why movo would take one and refuse another
export default async (t) => {
  if (t.real) {
    await t.press('Try a search');
    await t.press('Arrival');
  }
  await t.see('movo would take this one');
  await t.see('Good enough too, in this order');
  await t.see('Refused, and why');
  await t.see('Filmed in a cinema');
  await t.see('Closest to the size you want');
  await t.look('arrival');
  await t.choose('Choose for', 'Small files: 1080p, about 2 to 5 GB a movie');
  await t.see('4K isn\'t in "Small files"');
  await t.look('small');
  await t.choose('Choose for', 'Best there is: 4K with HDR, up to 80 GB a movie');
  await t.gone('isn\'t in "Small files"');
  await t.see('Untouched disc copy');
  await t.look('best');
  await t.type('Movie or series', 'zzzz');
  await t.see('Nothing by that name. Try Arrival or Slow Horses.');
  await t.look('no title');
  await t.type('Movie or series', 'Nosfe');
  await t.press('Nosferatu');
  // What the archive has is called the way somebody uploaded it
  await t.see(t.real ? 'Nosferatu (1922)' : 'Nosferatu.1922.');
  await t.see('Internet Archive: 4 results');
  await t.look('free');
  await t.type('Movie or series', 'Slow Ho');
  await t.press('Slow Horses');
  await t.see('Season');
  await t.see('movo would take this one');
  await t.look('series');
  await t.choose('Season', 'Season 2');
  await t.see('Slow.Horses.S02');
  await t.press('Done');
  await t.gone('Refused, and why');
  if (t.real) t.is((await t.api('GET', '/downloads')).items?.filter?.((d) => /Nosferatu/.test(d.name ?? '')) ?? [], [], 'nothing is downloaded');
};
