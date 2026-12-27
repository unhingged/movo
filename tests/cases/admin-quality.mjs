import { becomes, held } from './_indexers.mjs';

// Switch between the three choices and watch the example change
export default async (t) => {
  const now = async (wanted) => { if (t.real) await becomes(t, async () => { const q = await t.api('GET', '/quality'); return [q.movies, q.series, q.languages]; }, wanted, 'the quality'); };
  await t.see('Good on a TV');
  await t.see('4K, from a streaming service, HDR');
  await t.look('tv');
  await t.press('Small files');
  await t.see('4K isn\'t in "Small files"');
  await t.look('small');
  await now(['small', 'tv', ['English', 'Hungarian']]);
  await t.press('Best there is');
  await t.see('4K, untouched disc copy, HDR');
  await t.look('best');
  await now(['best', 'tv', ['English', 'Hungarian']]);
  await t.choose('Try it on', 'Dune');
  await t.look('dune');
  await t.press('German');
  await t.gone('German only');
  await now(['best', 'tv', ['English', 'Hungarian', 'German']]);
  await t.press('English');
  await t.see('English only');
  await t.look('no english');
  await held(t, async () => {
    await t.press('English');
    await t.press('Hungarian');
    await t.press('German');
  });
  await now(['best', 'tv', ['English']]);
  await t.press('Series');
  await t.look('series');
  await t.press('Small files');
  await now(['best', 'small', ['English']]);
  await t.choose('Try it on', 'The Bear');
  await t.look('the bear');
  await t.go('settings');
  await t.see('Best there is for movies, small files for series');
};
