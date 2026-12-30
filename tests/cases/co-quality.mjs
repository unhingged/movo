import { becomes } from './_indexers.mjs';

// Small files for the children's folder, while everything else stays as it is. What a rule decides by the file has no quality of its own
export default async (t) => {
  const kids = async () => (await t.api('GET', '/library/folders')).find((f) => f.path === '/media/Kids');
  await t.see('/media/Kids');
  await t.look('folders');
  await t.press('/media/Kids');
  await t.see('1080p or 4K, about 6 to 20 GB a movie. Choose another one to have it only in this folder.');
  await t.look('as for all');
  await t.choose('Quality', 'Small files');
  await t.see('1080p, about 2 to 5 GB a movie. Only for new movies that go in here.');
  await t.look('its own');
  await t.press('Done');
  await t.see('Small files');
  await t.look('list');
  if (t.real) await becomes(t, async () => (await kids()).qualityId, 'small', 'the quality of the folder');
  await t.go('settings-quality');
  await t.see('/media/Kids takes "Small files"');
  await t.look('quality page');

  // A film for children goes there, so it takes the small file. Any other one doesn't
  if (t.real) {
    const ask = async (titleId) => (await t.api('GET', `/requests/title/${titleId}`)).choices;

    t.is([(await ask('m-346648')).default, (await ask('m-346648')).folder], ['small', '/media/Kids'], 'what Paddington 2 takes');
    t.is([(await ask('m-438631')).default, (await ask('m-438631')).folder], ['tv', null], 'what Dune takes');
  }

  await t.go('settings-folders');
  await t.press('/media/Kids');
  await t.choose('Quality', 'As for all movies: Good on a TV');
  await t.see('Choose another one to have it only in this folder.');
  await t.press('Done');
  await t.gone('Small files');
  if (t.real) await becomes(t, async () => (await kids()).qualityId, null, 'the folder without one');
};
